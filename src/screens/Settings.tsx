import { useState } from 'react';
import { errText, supabase } from '../lib/supabase';
import type { Family } from '../lib/useFamily';

export default function Settings({ family, isAdmin, onClose, onLeft }: {
  family: Family; isAdmin: boolean; onClose: () => void; onLeft: () => void;
}) {
  const { household, members, me } = family;
  const [budget, setBudget] = useState(household?.monthly_budget ? String(household.monthly_budget) : '');
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const link = household ? `${location.origin}/?code=${household.join_code}` : '';
  const shareText = household
    ? `Join our family budget app "${household.name}": ${link}\nFamily code: ${household.join_code}`
    : '';

  const saveBudget = async () => {
    setError(null);
    const n = parseFloat(budget || '0');
    if (isNaN(n) || n < 0) return setError('Write a number');
    const { error } = await supabase.from('households').update({ monthly_budget: n }).eq('id', me.household_id);
    if (error) return setError(errText(error));
    await family.loadMeta();
    setMsg('Budget saved');
  };

  const setRole = async (id: string, role: 'admin' | 'member') => {
    setError(null);
    const { error } = await supabase.from('members').update({ role }).eq('id', id);
    if (error) setError(errText(error));
    family.loadMeta();
  };

  const leave = async () => {
    if (!confirm('Sign out on this phone? You can come back with the family code, your name and PIN.')) return;
    await supabase.auth.signOut();
    onLeft();
  };

  return (
    <div className="sheet-bg" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-head">
          <h2>Settings</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close">✕</button>
        </div>

        <div className="card">
          <div className="field-label">Invite family</div>
          <div className="code">{household?.join_code}</div>
          <p className="hint">Each person opens the link, writes their name and picks a 4-number PIN.</p>
          <div className="row gap">
            <a className="btn primary" href={`https://wa.me/?text=${encodeURIComponent(shareText)}`} target="_blank" rel="noreferrer">Share on WhatsApp</a>
            <button className="btn ghost" onClick={() => { navigator.clipboard?.writeText(shareText); setMsg('Copied'); }}>Copy</button>
          </div>
        </div>

        <div className="card">
          <div className="field-label">Monthly budget (Rs)</div>
          {isAdmin ? (
            <div className="row gap">
              <input inputMode="decimal" value={budget} onChange={(e) => setBudget(e.target.value.replace(/[^\d.]/g, ''))} placeholder="e.g. 80000" />
              <button className="btn primary" onClick={saveBudget}>Save</button>
            </div>
          ) : (
            <p>{household?.monthly_budget ? `Rs ${household.monthly_budget.toLocaleString('en-PK')}` : 'Not set'} <span className="hint">(only admin can change)</span></p>
          )}
        </div>

        <div className="card">
          <div className="field-label">Family members ({members.length})</div>
          {members.map((m) => (
            <div key={m.id} className="recent-row">
              <span>{m.name}{m.id === me.id ? ' (you)' : ''}</span>
              {isAdmin && m.id !== me.id ? (
                <button className="chip" onClick={() => setRole(m.id, m.role === 'admin' ? 'member' : 'admin')}>
                  {m.role === 'admin' ? '⭐ Admin' : 'Member'}
                </button>
              ) : (
                <span className="muted">{m.role === 'admin' ? '⭐ Admin' : 'Member'}</span>
              )}
            </div>
          ))}
          {isAdmin && <p className="hint">Tap Member/Admin to change it. Admins set the budget and can delete any entry.</p>}
        </div>

        {msg && <p className="ok">{msg}</p>}
        {error && <p className="error">{error}</p>}
        <button className="btn ghost" onClick={leave}>Sign out on this phone</button>
      </div>
    </div>
  );
}
