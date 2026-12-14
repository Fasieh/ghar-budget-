// Speech text → fields. Uses free Gemini (if switched on) and always has the built-in parser as backup.
import { supabase } from './supabase';
import { findPerson, parseSpeech, type Parsed, type Person } from './parser';
import { CATEGORIES, type Category } from './categories';

let aiOff = false; // remember a 501 so we don't keep asking

export async function understand(text: string, people: Person[]): Promise<Parsed & { by: 'ai' | 'built-in' }> {
  const local = parseSpeech(text, people);
  if (aiOff || !navigator.onLine) return { ...local, by: 'built-in' };
  try {
    const { data } = await supabase.auth.getSession();
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 6000);
    const r = await fetch('/api/parse', {
      method: 'POST',
      signal: ctrl.signal,
      headers: { 'content-type': 'application/json', authorization: `Bearer ${data.session?.access_token ?? ''}` },
      body: JSON.stringify({ text, people: people.map((p) => p.name) }),
    });
    clearTimeout(timer);
    if (r.status === 501 || r.status === 404) aiOff = true;
    if (!r.ok) return { ...local, by: 'built-in' };
    const ai = (await r.json()) as {
      intent?: string; items?: { name?: string; qty?: string | null; price?: number | null }[]; total?: number | null;
      category?: string; person?: string | null; urgent?: boolean;
    };
    const items = (ai.items ?? [])
      .filter((i) => i.name && String(i.name).trim())
      .map((i) => ({
        name: String(i.name).trim(),
        qty: i.qty ? String(i.qty) : undefined,
        price: typeof i.price === 'number' && i.price >= 0 ? i.price : undefined,
      }));
    if (!items.length && !local.items.length && ai.total == null) return { ...local, by: 'built-in' };
    const intent = ai.intent === 'need' ? 'need' : 'bought';
    // AI's pick must be an exact family name; otherwise trust the built-in name matcher (which asks on a tie like "Faiza")
    const exact = people.find((p) => p.name.toLowerCase() === String(ai.person ?? '').toLowerCase());
    const fromAi = exact ? { id: exact.id } : ai.person ? findPerson(String(ai.person), people) : { id: null };
    const person = local.askPerson && !exact ? null : fromAi.id ? { id: fromAi.id } : null;
    const category = (CATEGORIES.find((c) => c.name === ai.category)?.name ?? local.category) as Category;
    const total = intent === 'need' ? null : typeof ai.total === 'number' && ai.total >= 0 ? ai.total : local.total;
    const warnings: string[] = local.warnings.filter((w) => w.startsWith('Which one'));
    if (intent === 'bought' && total == null) warnings.push('No amount heard. Type how much you paid.');
    return {
      intent, items: items.length ? items : local.items, total, category,
      personId: person?.id ?? local.personId, askPerson: person ? undefined : local.askPerson, urgent: Boolean(ai.urgent) || local.urgent, warnings, by: 'ai',
    };
  } catch {
    return { ...local, by: 'built-in' };
  }
}
