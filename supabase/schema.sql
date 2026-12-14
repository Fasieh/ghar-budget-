-- Ghar Budget: run this whole file once in Supabase -> SQL Editor -> New query -> Run.
-- Safe to re-run: it drops nothing that holds data.

create extension if not exists pgcrypto with schema extensions;

-- ---------- tables ----------
create table if not exists households (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  join_code text not null unique,
  monthly_budget numeric(12,2) not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists members (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references households(id) on delete cascade,
  user_id uuid unique,                       -- auth.users id of the phone currently signed in as this person
  name text not null,
  role text not null default 'member' check (role in ('admin','member')),
  pin_hash text not null,
  failed_pins int not null default 0,
  locked_until timestamptz,
  created_at timestamptz not null default now(),
  unique (household_id, name)
);

create table if not exists purchases (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references households(id) on delete cascade,
  paid_by uuid not null references members(id),
  created_by uuid not null references members(id),
  total numeric(12,2) not null check (total >= 0),
  category text not null default 'Other',
  note text,
  transcript text,                          -- what was said, kept for auditing voice entries
  bought_on date not null default current_date,
  created_at timestamptz not null default now()
);

create table if not exists purchase_items (
  id uuid primary key default gen_random_uuid(),
  purchase_id uuid not null references purchases(id) on delete cascade,
  household_id uuid not null references households(id) on delete cascade,
  name text not null,
  qty text,
  price numeric(12,2)                       -- null when only a combined total was given (no invented splits)
);

create table if not exists list_items (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references households(id) on delete cascade,
  name text not null,
  qty text,
  category text not null default 'Other',
  urgent boolean not null default false,
  requested_by uuid references members(id),
  status text not null default 'needed' check (status in ('needed','bought')),
  purchase_id uuid references purchases(id) on delete set null,
  created_at timestamptz not null default now(),
  bought_at timestamptz
);

create index if not exists purchases_household_date on purchases (household_id, bought_on);
create index if not exists list_items_household_status on list_items (household_id, status);
create index if not exists purchase_items_purchase on purchase_items (purchase_id);

-- ---------- helpers ----------
create or replace function my_member_id() returns uuid
language sql stable security definer set search_path = public as $$
  select id from members where user_id = auth.uid()
$$;

create or replace function my_household() returns uuid
language sql stable security definer set search_path = public as $$
  select household_id from members where user_id = auth.uid()
$$;

create or replace function i_am_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select role = 'admin' from members where user_id = auth.uid()), false)
$$;

-- ---------- row level security ----------
alter table households enable row level security;
alter table members enable row level security;
alter table purchases enable row level security;
alter table purchase_items enable row level security;
alter table list_items enable row level security;

drop policy if exists hh_read on households;
create policy hh_read on households for select using (id = my_household());
drop policy if exists hh_admin_update on households;
create policy hh_admin_update on households for update using (id = my_household() and i_am_admin());

drop policy if exists mem_read on members;
create policy mem_read on members for select using (household_id = my_household());
drop policy if exists mem_admin_update on members;
create policy mem_admin_update on members for update using (household_id = my_household() and i_am_admin());
drop policy if exists mem_admin_delete on members;
create policy mem_admin_delete on members for delete using (household_id = my_household() and i_am_admin() and user_id is distinct from auth.uid());

drop policy if exists pur_read on purchases;
create policy pur_read on purchases for select using (household_id = my_household());
drop policy if exists pur_insert on purchases;
create policy pur_insert on purchases for insert with check (household_id = my_household() and created_by = my_member_id());
drop policy if exists pur_change on purchases;
create policy pur_change on purchases for update using (household_id = my_household() and (created_by = my_member_id() or i_am_admin()));
drop policy if exists pur_delete on purchases;
create policy pur_delete on purchases for delete using (household_id = my_household() and (created_by = my_member_id() or i_am_admin()));

drop policy if exists pi_all on purchase_items;
create policy pi_all on purchase_items for all using (household_id = my_household()) with check (household_id = my_household());

drop policy if exists li_all on list_items;
create policy li_all on list_items for all using (household_id = my_household()) with check (household_id = my_household());

-- Members may not change their own role; only admins update members (policy above), and
-- this trigger blocks an admin from demoting the last admin.
create or replace function keep_one_admin() returns trigger
language plpgsql as $$
begin
  if old.role = 'admin' and new.role <> 'admin'
     and (select count(*) from members where household_id = old.household_id and role = 'admin') <= 1 then
    raise exception 'The family needs at least one admin';
  end if;
  return new;
end $$;
drop trigger if exists members_keep_admin on members;
create trigger members_keep_admin before update on members for each row execute function keep_one_admin();

-- ---------- sign-up / join (run as the database owner, checked here) ----------
create or replace function create_household(p_household text, p_name text, p_pin text)
returns uuid language plpgsql security definer set search_path = public, extensions as $$
declare v_hh uuid; v_code text;
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  if length(coalesce(p_pin,'')) < 4 then raise exception 'PIN must be 4 digits'; end if;
  if length(trim(coalesce(p_name,''))) = 0 then raise exception 'Name is required'; end if;
  update members set user_id = null where user_id = auth.uid() and role = 'member';
  if exists (select 1 from members where user_id = auth.uid()) then
    raise exception 'This phone is already the admin of a family';
  end if;
  loop
    v_code := upper(substr(encode(gen_random_bytes(6), 'hex'), 1, 6));
    exit when not exists (select 1 from households where join_code = v_code);
  end loop;
  insert into households(name, join_code) values (trim(p_household), v_code) returning id into v_hh;
  insert into members(household_id, user_id, name, role, pin_hash)
    values (v_hh, auth.uid(), trim(p_name), 'admin', crypt(p_pin, gen_salt('bf')));
  return v_hh;
end $$;

-- New name -> new member. Existing name -> PIN must match, and this phone takes over that person
-- (lost phone, new phone, cleared browser).
drop function if exists join_household(text,text,text);
create or replace function join_household(p_code text, p_name text, p_pin text)
returns text language plpgsql security definer set search_path = public, extensions as $$
-- Returns 'ok' or an error message. Errors are returned, not raised, so the wrong-PIN counter is kept.
declare v_hh uuid; v_mem members%rowtype;
begin
  if auth.uid() is null then return 'Not signed in'; end if;
  if length(coalesce(p_pin,'')) < 4 then return 'PIN must be 4 digits'; end if;
  if length(trim(coalesce(p_name,''))) = 0 then return 'Name is required'; end if;
  select id into v_hh from households where join_code = upper(trim(p_code));
  if v_hh is null then return 'Family code not found'; end if;
  select * into v_mem from members where household_id = v_hh and lower(name) = lower(trim(p_name));
  if found then
    if v_mem.locked_until > now() then return 'Too many wrong PINs. Try again in 15 minutes'; end if;
    if v_mem.pin_hash <> crypt(p_pin, v_mem.pin_hash) then
      update members set failed_pins = failed_pins + 1,
        locked_until = case when failed_pins + 1 >= 5 then now() + interval '15 minutes' end
        where id = v_mem.id;
      return 'Wrong PIN';
    end if;
    update members set user_id = null where user_id = auth.uid() and id <> v_mem.id;
    update members set user_id = auth.uid(), failed_pins = 0, locked_until = null where id = v_mem.id;
  else
    update members set user_id = null where user_id = auth.uid();
    insert into members(household_id, user_id, name, role, pin_hash)
      values (v_hh, auth.uid(), trim(p_name), 'member', crypt(p_pin, gen_salt('bf')));
  end if;
  return 'ok';
end $$;

-- Save a purchase, its items, and tick off matching list items in one go.
create or replace function log_purchase(
  p_total numeric, p_category text, p_paid_by uuid, p_items jsonb,
  p_list_item_ids uuid[] default '{}', p_note text default null,
  p_transcript text default null, p_bought_on date default current_date)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_hh uuid := my_household(); v_me uuid := my_member_id(); v_pid uuid; v_item jsonb;
begin
  if v_hh is null then raise exception 'Join a family first'; end if;
  if p_total is null or p_total < 0 then raise exception 'Amount is required'; end if;
  if not exists (select 1 from members where id = p_paid_by and household_id = v_hh) then
    raise exception 'Payer is not in this family';
  end if;
  insert into purchases(household_id, paid_by, created_by, total, category, note, transcript, bought_on)
    values (v_hh, p_paid_by, v_me, p_total, coalesce(nullif(p_category,''),'Other'), p_note, p_transcript, coalesce(p_bought_on, current_date))
    returning id into v_pid;
  for v_item in select * from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) loop
    if length(trim(coalesce(v_item->>'name',''))) > 0 then
      insert into purchase_items(purchase_id, household_id, name, qty, price)
        values (v_pid, v_hh, trim(v_item->>'name'), nullif(v_item->>'qty',''), nullif(v_item->>'price','')::numeric);
    end if;
  end loop;
  update list_items set status = 'bought', purchase_id = v_pid, bought_at = now()
    where household_id = v_hh and id = any(coalesce(p_list_item_ids, '{}'));
  return v_pid;
end $$;

revoke all on function create_household(text,text,text) from public;
revoke all on function join_household(text,text,text) from public;
revoke all on function log_purchase(numeric,text,uuid,jsonb,uuid[],text,text,date) from public;
grant execute on function create_household(text,text,text) to authenticated;
grant execute on function join_household(text,text,text) to authenticated;
grant execute on function log_purchase(numeric,text,uuid,jsonb,uuid[],text,text,date) to authenticated;

-- Hide PIN hashes from the app: members can read every column except pin_hash.
revoke select on members from anon, authenticated;
grant select (id, household_id, user_id, name, role, created_at) on members to authenticated;
grant update (name, role) on members to authenticated;

-- ---------- live updates ----------
do $$ begin
  begin alter publication supabase_realtime add table list_items; exception when others then null; end;
  begin alter publication supabase_realtime add table purchases; exception when others then null; end;
end $$;
