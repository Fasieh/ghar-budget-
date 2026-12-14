import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase, MEMBER_COLS, type Household, type ListItem, type Member, type Purchase } from './supabase';

export type Family = ReturnType<typeof useFamily>;

export function monthRange(key: string) {
  const [y, m] = key.split('-').map(Number);
  const next = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`;
  return { from: `${key}-01`, to: `${next}-01` };
}

export function useFamily(me: Member, month: string) {
  const [household, setHousehold] = useState<Household | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [list, setList] = useState<ListItem[]>([]);
  const [purchases, setPurchases] = useState<Purchase[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadMeta = useCallback(async () => {
    const [h, m] = await Promise.all([
      supabase.from('households').select('id, name, join_code, monthly_budget').eq('id', me.household_id).single(),
      supabase.from('members').select(MEMBER_COLS).eq('household_id', me.household_id).order('created_at'),
    ]);
    if (h.error) setError(h.error.message);
    if (h.data) setHousehold({ ...h.data, monthly_budget: Number(h.data.monthly_budget) });
    if (m.data) setMembers(m.data as Member[]);
  }, [me.household_id]);

  const loadList = useCallback(async () => {
    const weekAgo = new Date(Date.now() - 7 * 864e5).toISOString();
    const { data, error } = await supabase
      .from('list_items')
      .select('*')
      .eq('household_id', me.household_id)
      .or(`status.eq.needed,bought_at.gte.${weekAgo}`)
      .order('urgent', { ascending: false })
      .order('created_at', { ascending: true });
    if (error) setError(error.message);
    else setList(data as ListItem[]);
  }, [me.household_id]);

  const loadPurchases = useCallback(async () => {
    const { from, to } = monthRange(month);
    const { data, error } = await supabase
      .from('purchases')
      .select('*, purchase_items(*)')
      .eq('household_id', me.household_id)
      .gte('bought_on', from)
      .lt('bought_on', to)
      .order('bought_on', { ascending: false })
      .order('created_at', { ascending: false });
    if (error) setError(error.message);
    else setPurchases((data as Purchase[]).map((p) => ({ ...p, total: Number(p.total) })));
  }, [me.household_id, month]);

  const refresh = useCallback(async () => {
    await Promise.all([loadMeta(), loadList(), loadPurchases()]);
    setLoading(false);
  }, [loadMeta, loadList, loadPurchases]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  // Live sync: anyone in the family adds or buys something, every phone updates.
  useEffect(() => {
    const filter = `household_id=eq.${me.household_id}`;
    const ch = supabase
      .channel(`family-${me.household_id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'list_items', filter }, () => loadList())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'purchases', filter }, () => loadPurchases())
      .subscribe();
    const onFocus = () => refresh();
    window.addEventListener('focus', onFocus);
    return () => {
      supabase.removeChannel(ch);
      window.removeEventListener('focus', onFocus);
    };
  }, [me.household_id, loadList, loadPurchases, refresh]);

  const nameOf = useMemo(() => {
    const map = new Map(members.map((m) => [m.id, m.name]));
    return (id: string | null | undefined) => (id ? map.get(id) ?? 'Someone' : 'Someone');
  }, [members]);

  return { me, household, members, list, purchases, loading, error, setError, refresh, loadList, loadPurchases, loadMeta, nameOf };
}
