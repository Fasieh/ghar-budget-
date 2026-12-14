import { useMemo, useState } from 'react';
import { CATEGORIES, iconFor } from '../lib/categories';
import { categorize, sameThing } from '../lib/parser';
import { errText, rs, supabase, today } from '../lib/supabase';
import type { Family } from '../lib/useFamily';

export type Draft = {
  intent: 'bought' | 'need';
  items: { name: string; qty?: string; price?: number }[];
  total: number | null;
  category: string;
  personId: string | null;
  askPerson?: string[];
  urgent: boolean;
  transcript?: string;
  listItemIds?: string[]; // when coming from the list: these get ticked off
  warnings?: string[];
  by?: string;
};

type Row = { name: string; qty: string; price: string };


export default function ConfirmSheet({ family, draft, onClose, onSaved }: {
  family: Family; draft: Draft; onClose: () => void; onSaved: (msg: string) => void;
}) {
  const { me, members, list } = family;
  const [intent, setIntent] = useState(draft.intent);
  const [rows, setRows] = useState<Row[]>(
    draft.items.length
      ? draft.items.map((i) => ({ name: i.name, qty: i.qty ?? '', price: i.price !== undefined ? String(i.price) : '' }))
      : [{ name: '', qty: '', price: '' }],
  );
  const [total, setTotal] = useState(draft.total !== null ? String(draft.total) : '');
  const [category, setCategory] = useState(draft.category || 'Other');
  const [person, setPerson] = useState(draft.personId ?? (draft.askPerson?.length ? '' : me.id));
  const [urgent, setUrgent] = useState(draft.urgent);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const needed = list.filter((i) => i.status === 'needed');
  const [ticks, setTicks] = useState<Set<string>>(() => {
    if (draft.listItemIds) return new Set(draft.listItemIds);
    const s = new Set<string>();
    for (const it of draft.items) for (const n of needed) if (sameThing(it.name, n.name)) s.add(n.id);
    return s;
  });
  const [showAllList, setShowAllList] = useState(false);

  const itemSum = useMemo(() => {
    const prices = rows.filter((r) => r.name.trim()).map((r) => parseFloat(r.price));
    return prices.length && prices.every((p) => !isNaN(p)) ? prices.reduce((a, b) => a + b, 0) : null;
  }, [rows]);

  const setRow = (i: number, patch: Partial<Row>) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  const save = async () => {
    setError(null);
    const items = rows.filter((r) => r.name.trim());
    setBusy(true);
    try {
      if (intent === 'need') {
        if (!items.length) throw new Error('Add at least one item');
        if (!person) throw new Error('Tap who is asking');
        const { error } = await supabase.from('list_items').insert(
          items.map((r) => {
            const c = categorize(r.name);
            return {
              household_id: me.household_id, name: r.name.trim(), qty: r.qty.trim() || null,
              category: c === 'Other' ? category : c, urgent, requested_by: person,
            };
          }),
        );
        if (error) throw error;
        await family.loadList();
        onSaved(`Added ${items.length} item${items.length > 1 ? 's' : ''} to the list`);
      } else {
        const amount = parseFloat(total);
        if (isNaN(amount) || amount <= 0) throw new Error('Write how much was paid');
        if (!person) throw new Error('Tap who paid');
        const { error } = await supabase.rpc('log_purchase', {
          p_total: amount,
          p_category: category,
          p_paid_by: person,
          p_items: items.map((r) => ({ name: r.name.trim(), qty: r.qty.trim(), price: r.price.trim() })),
          p_list_item_ids: [...ticks],
          p_note: null,
          p_transcript: draft.transcript ?? null,
          p_bought_on: today(),
        });
        if (error) throw error;
        await Promise.all([family.loadList(), family.loadPurchases()]);
        onSaved(`Saved ${rs(amount)} for ${category}`);
      }
    } catch (e) {
      setError(errText(e));
    } finally {
      setBusy(false);
    }
  };

  const orderedList = [...needed].sort((a, b) => Number(ticks.has(b.id)) - Number(ticks.has(a.id)));
  const visibleList = showAllList ? orderedList : orderedList.filter((n) => ticks.has(n.id));

  return (
    <div className="sheet-bg" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-head">
          <h2>Check and save</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close">✕</button>
        </div>

        {draft.transcript && (
          <p className="heard">🎤 “{draft.transcript}”{draft.by === 'ai' ? ' · AI' : ''}</p>
        )}
        {draft.warnings?.map((w) => <p key={w} className="warn">⚠️ {w}</p>)}
        {draft.askPerson && draft.askPerson.length > 0 && (
          <div className="chips">
            {members.filter((m) => draft.askPerson!.includes(m.id)).map((m) => (
              <button key={m.id} className={`chip ${person === m.id ? 'on' : 'ask'}`} onClick={() => setPerson(m.id)}>{m.name}</button>
            ))}
          </div>
        )}

        <div className="seg">
          <button className={intent === 'bought' ? 'on' : ''} onClick={() => setIntent('bought')}>🧾 I bought</button>
          <button className={intent === 'need' ? 'on' : ''} onClick={() => setIntent('need')}>📝 We need</button>
        </div>

        {intent === 'bought' && (
          <label className="amount">Total paid (Rs)
            <input inputMode="decimal" value={total} onChange={(e) => setTotal(e.target.value.replace(/[^\d.]/g, ''))} placeholder="0" />
          </label>
        )}
        {intent === 'bought' && itemSum !== null && itemSum !== parseFloat(total) && (
          <button className="link" onClick={() => setTotal(String(itemSum))}>Items add up to {rs(itemSum)}. Use that?</button>
        )}

        <div className="field-label">Items</div>
        {rows.map((r, i) => (
          <div className="item-row" key={i}>
            <input className="grow" value={r.name} placeholder="Item" onChange={(e) => setRow(i, { name: e.target.value })} />
            <input className="qty" value={r.qty} placeholder="Qty" onChange={(e) => setRow(i, { qty: e.target.value })} />
            {intent === 'bought' && (
              <input className="price" inputMode="decimal" value={r.price} placeholder="Rs" onChange={(e) => setRow(i, { price: e.target.value.replace(/[^\d.]/g, '') })} />
            )}
            <button className="icon-btn small" aria-label="Remove item" onClick={() => setRows((rs) => rs.filter((_, j) => j !== i))}>✕</button>
          </div>
        ))}
        <button className="link" onClick={() => setRows((rs) => [...rs, { name: '', qty: '', price: '' }])}>+ Add item</button>
        {intent === 'bought' && <p className="hint">Item prices are optional. Leave them empty if you only know the total.</p>}

        <div className="field-label">Category</div>
        <div className="chips">
          {CATEGORIES.map((c) => (
            <button key={c.name} className={`chip ${category === c.name ? 'on' : ''}`} onClick={() => setCategory(c.name)}>
              {iconFor(c.name)} {c.name}
            </button>
          ))}
        </div>

        <div className="field-label">{intent === 'bought' ? 'Who paid?' : 'Who is asking?'}</div>
        <div className="chips">
          {members.map((m) => (
            <button key={m.id} className={`chip ${person === m.id ? 'on' : ''} ${!person && draft.askPerson?.includes(m.id) ? 'ask' : ''}`}
              onClick={() => setPerson(m.id)}>{m.name}</button>
          ))}
        </div>

        {intent === 'need' && (
          <label className="check-row"><input type="checkbox" checked={urgent} onChange={(e) => setUrgent(e.target.checked)} /> 🔴 Urgent</label>
        )}

        {intent === 'bought' && needed.length > 0 && (
          <>
            <div className="field-label">Tick off from the list</div>
            {visibleList.map((n) => (
              <label key={n.id} className="check-row">
                <input type="checkbox" checked={ticks.has(n.id)} onChange={(e) => {
                  const s = new Set(ticks);
                  if (e.target.checked) s.add(n.id); else s.delete(n.id);
                  setTicks(s);
                }} />
                {n.name}{n.qty ? ` · ${n.qty}` : ''}
              </label>
            ))}
            {!showAllList && orderedList.length > visibleList.length && (
              <button className="link" onClick={() => setShowAllList(true)}>Show all {orderedList.length} list items</button>
            )}
          </>
        )}

        {error && <p className="error">{error}</p>}
        <button className="btn primary big" disabled={busy} onClick={save}>{busy ? 'Saving…' : '✅ Save'}</button>
      </div>
    </div>
  );
}
