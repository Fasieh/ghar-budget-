import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const configured = Boolean(url && key);
export const supabase = createClient(url ?? 'http://localhost', key ?? 'missing', {
  auth: { persistSession: true, autoRefreshToken: true },
});

export type Member = { id: string; household_id: string; user_id: string | null; name: string; role: 'admin' | 'member' };
export type Household = { id: string; name: string; join_code: string; monthly_budget: number };
export type ListItem = {
  id: string; household_id: string; name: string; qty: string | null; category: string; urgent: boolean;
  requested_by: string | null; status: 'needed' | 'bought'; purchase_id: string | null; created_at: string; bought_at: string | null;
};
export type PurchaseItem = { id: string; purchase_id: string; name: string; qty: string | null; price: number | null };
export type Purchase = {
  id: string; household_id: string; paid_by: string; created_by: string; total: number; category: string;
  note: string | null; transcript: string | null; bought_on: string; created_at: string; purchase_items?: PurchaseItem[];
};

export const MEMBER_COLS = 'id, household_id, user_id, name, role';

export function errText(e: unknown): string {
  if (!e) return 'Something went wrong';
  if (typeof e === 'string') return e;
  const m = (e as { message?: string }).message ?? String(e);
  return m.replace(/^.*?ERROR:\s*/, '');
}

export const rs = (n: number | null | undefined) =>
  n === null || n === undefined ? '—' : `Rs ${Math.round(n).toLocaleString('en-PK')}`;

export const monthKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
export const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
