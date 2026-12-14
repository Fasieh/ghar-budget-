import { useEffect, useRef, useState } from 'react';
import { listen, speechSupported, type Listener } from '../lib/speech';
import { understand } from '../lib/understand';
import { rs } from '../lib/supabase';
import type { Family } from '../lib/useFamily';
import ConfirmSheet, { type Draft } from './ConfirmSheet';
import { BudgetBar } from './MonthScreen';

const LANGS = [
  { code: 'en-IN', label: 'English / Roman Urdu' },
  { code: 'ur-PK', label: 'اردو' },
];

export default function SpeakScreen({ family, onOpenList }: { family: Family; onOpenList: () => void }) {
  const [lang, setLang] = useState(() => localStorage.getItem('voice-lang') ?? 'en-IN');
  const [listening, setListening] = useState(false);
  const [heard, setHeard] = useState('');
  const [thinking, setThinking] = useState(false);
  const [typing, setTyping] = useState(!speechSupported());
  const [typed, setTyped] = useState('');
  const [draft, setDraft] = useState<Draft | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const rec = useRef<Listener | null>(null);
  const heardRef = useRef('');

  useEffect(() => () => rec.current?.stop(), []);
  useEffect(() => {
    if (!msg) return;
    const t = setTimeout(() => setMsg(null), 3500);
    return () => clearTimeout(t);
  }, [msg]);

  const process = async (text: string) => {
    const clean = text.trim();
    if (!clean) return;
    setThinking(true);
    const people = family.members.map((m) => ({ id: m.id, name: m.name }));
    const p = await understand(clean, people);
    setThinking(false);
    setDraft({ ...p, transcript: clean });
  };

  const start = () => {
    setErr(null);
    setHeard('');
    heardRef.current = '';
    const r = listen(
      lang,
      (t) => {
        heardRef.current = t;
        setHeard(t);
      },
      (e) => {
        setListening(false);
        rec.current = null;
        if (e) setErr(e);
        else process(heardRef.current);
      },
    );
    if (!r) {
      setTyping(true);
      return;
    }
    rec.current = r;
    setListening(true);
  };
  const stop = () => rec.current?.stop();

  const spent = family.purchases.reduce((a, p) => a + p.total, 0);
  const budget = family.household?.monthly_budget ?? 0;
  const needed = family.list.filter((i) => i.status === 'needed');
  const urgent = needed.filter((i) => i.urgent).length;

  return (
    <div className="speak">
      <BudgetBar spent={spent} budget={budget} compact />

      {needed.length > 0 && (
        <button className="list-peek" onClick={onOpenList}>
          📝 {needed.length} item{needed.length > 1 ? 's' : ''} on the list{urgent ? ` · 🔴 ${urgent} urgent` : ''} →
        </button>
      )}

      {msg && <div className="toast">✅ {msg}</div>}

      {!typing ? (
        <div className="mic-area">
          <button className={`mic ${listening ? 'live' : ''}`} onClick={listening ? stop : start} disabled={thinking}>
            {thinking ? '⏳' : listening ? '⏹' : '🎤'}
          </button>
          <div className="mic-label">
            {thinking ? 'Understanding…' : listening ? 'Listening… tap to finish' : 'Tap and speak'}
          </div>
          {heard && <p className="heard live-text">“{heard}”</p>}
          {err && <p className="error">{err}</p>}
          {!listening && !heard && !thinking && (
            <div className="examples">
              <p>Try saying:</p>
              <p>“Bought 2 kg doodh and bread for 650”</p>
              <p>“Petrol 3000 rupay, Ali ne diye”</p>
              <p>“Ammi needs atta and cheeni, urgent”</p>
            </div>
          )}
          <div className="row gap">
            <select value={lang} onChange={(e) => { setLang(e.target.value); localStorage.setItem('voice-lang', e.target.value); }}>
              {LANGS.map((l) => <option key={l.code} value={l.code}>{l.label}</option>)}
            </select>
            <button className="btn ghost" onClick={() => setTyping(true)}>⌨️ Type instead</button>
          </div>
        </div>
      ) : (
        <div className="type-area">
          {!speechSupported() && <p className="warn">Voice isn't available in this browser. Open the app in Chrome for voice.</p>}
          <textarea rows={3} value={typed} onChange={(e) => setTyped(e.target.value)}
            placeholder="e.g. bought milk and eggs for 540" />
          <button className="btn primary big" disabled={!typed.trim() || thinking} onClick={() => process(typed)}>
            {thinking ? 'Understanding…' : 'Next'}
          </button>
          {speechSupported() && <button className="btn ghost" onClick={() => setTyping(false)}>🎤 Use voice</button>}
        </div>
      )}

      <div className="row gap center">
        <button className="btn big soft" onClick={() => setDraft({ intent: 'bought', items: [], total: null, category: 'Grocery', personId: null, urgent: false })}>
          🧾 Log a purchase
        </button>
      </div>

      {family.purchases.length > 0 && (
        <div className="recent">
          <div className="field-label">Latest</div>
          {family.purchases.slice(0, 3).map((p) => (
            <div key={p.id} className="recent-row">
              <span>{p.purchase_items?.map((i) => i.name).join(', ') || p.category}</span>
              <b>{rs(p.total)}</b>
            </div>
          ))}
        </div>
      )}

      {draft && (
        <ConfirmSheet family={family} draft={draft} onClose={() => setDraft(null)}
          onSaved={(m) => { setDraft(null); setHeard(''); setTyped(''); setMsg(m); }} />
      )}
    </div>
  );
}
