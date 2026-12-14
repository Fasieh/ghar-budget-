import { useState } from 'react';
import { iconFor } from '../lib/categories';
import { categorize, parseSpeech } from '../lib/parser';
import { errText, supabase } from '../lib/supabase';
import type { Family } from '../lib/useFamily';
import ConfirmSheet, { type Draft } from './ConfirmSheet';

export default function ListScreen({ family }: { family: Family }) {
  const { me, list, nameOf } = family;
  const [text, setText] = useState('');
  const [urgent, setUrgent] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showBought, setShowBought] = useState(false);

  const needed = list.filter((i) => i.status === 'needed');
  const bought = list.filter((i) => i.status === 'bought').reverse();

  // "atta 5 kg, cheeni" → two list items. Fast path: no confirm screen.
  const add = async () => {
    const t = text.trim();
    if (!t) return;
    setError(null);
    const p = parseSpeech(t, family.members.map((m) => ({ id: m.id, name: m.name })));
    const items = p.items.length ? p.items : [{ name: t }];
    const { error } = await supabase.from('list_items').insert(
      items.map((i) => ({
        household_id: me.household_id, name: i.name, qty: 'qty' in i ? i.qty ?? null : null,
        category: categorize(i.name), urgent: urgent || p.urgent, requested_by: p.personId ?? me.id,
      })),
    );
    if (error) return setError(errText(error));
    setText('');
    setUrgent(false);
    family.loadList();
  };

  const remove = async (id: string) => {
    const { error } = await supabase.from('list_items').delete().eq('id', id);
    if (error) setError(errText(error));
    family.loadList();
  };

  const toggle = (id: string) => {
    const s = new Set(picked);
    if (s.has(id)) s.delete(id); else s.add(id);
    setPicked(s);
  };

  const buyPicked = () => {
    const items = needed.filter((i) => picked.has(i.id));
    const cats = items.map((i) => i.category);
    const top = cats.sort((a, b) => cats.filter((c) => c === b).length - cats.filter((c) => c === a).length)[0] ?? 'Grocery';
    setDraft({
      intent: 'bought', items: items.map((i) => ({ name: i.name, qty: i.qty ?? undefined })), total: null,
      category: top, personId: me.id, urgent: false, listItemIds: [...picked],
    });
  };

  return (
    <div className="list">
      <div className="add-bar">
        <input value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()}
          placeholder="What do we need?" />
        <button className={`icon-btn ${urgent ? 'urgent-on' : ''}`} aria-label="Urgent" onClick={() => setUrgent(!urgent)}>🔴</button>
        <button className="btn primary" onClick={add} disabled={!text.trim()}>Add</button>
      </div>
      {urgent && <p className="hint">Will be marked urgent</p>}
      {error && <p className="error">{error}</p>}

      {needed.length === 0 ? (
        <div className="empty">🎉 Nothing needed right now.</div>
      ) : (
        <>
          <p className="hint">Tap the items you bought, then press the green button.</p>
          {needed.map((i) => (
            <div key={i.id} className={`list-item ${picked.has(i.id) ? 'picked' : ''}`} onClick={() => toggle(i.id)}>
              <span className="tick">{picked.has(i.id) ? '✅' : '⬜'}</span>
              <span className="li-main">
                <span className="li-name">{i.urgent && '🔴 '}{i.name}{i.qty ? <span className="muted"> · {i.qty}</span> : null}</span>
                <span className="li-sub">{iconFor(i.category)} {i.category} · asked by {nameOf(i.requested_by)}</span>
              </span>
              <button className="icon-btn small" aria-label="Delete" onClick={(e) => { e.stopPropagation(); remove(i.id); }}>🗑</button>
            </div>
          ))}
        </>
      )}

      {bought.length > 0 && (
        <>
          <button className="link" onClick={() => setShowBought(!showBought)}>
            {showBought ? 'Hide' : 'Show'} bought this week ({bought.length})
          </button>
          {showBought && bought.map((i) => (
            <div key={i.id} className="list-item done">
              <span className="tick">✔️</span>
              <span className="li-main"><span className="li-name">{i.name}</span></span>
            </div>
          ))}
        </>
      )}

      {picked.size > 0 && (
        <button className="btn primary big floating" onClick={buyPicked}>✅ I bought {picked.size} item{picked.size > 1 ? 's' : ''}</button>
      )}

      {draft && (
        <ConfirmSheet family={family} draft={draft} onClose={() => setDraft(null)}
          onSaved={() => { setDraft(null); setPicked(new Set()); }} />
      )}
    </div>
  );
}
