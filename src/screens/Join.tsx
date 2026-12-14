import { useState } from 'react';
import { errText, supabase } from '../lib/supabase';

export default function Join({ onJoined }: { onJoined: () => void }) {
  const fromLink = new URLSearchParams(location.search).get('code') ?? '';
  const [mode, setMode] = useState<'join' | 'create'>(fromLink ? 'join' : 'join');
  const [code, setCode] = useState(fromLink.toUpperCase());
  const [family, setFamily] = useState('');
  const [name, setName] = useState('');
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setError(null);
    if (!name.trim()) return setError('Write your name');
    if (!/^\d{4}$/.test(pin)) return setError('PIN must be 4 numbers');
    setBusy(true);
    try {
      if (mode === 'create') {
        if (!family.trim()) throw new Error('Write a family name');
        const { error } = await supabase.rpc('create_household', { p_household: family, p_name: name, p_pin: pin });
        if (error) throw error;
      } else {
        if (!code.trim()) throw new Error('Write the family code');
        const { data, error } = await supabase.rpc('join_household', { p_code: code, p_name: name, p_pin: pin });
        if (error) throw error;
        if (data !== 'ok') throw new Error(String(data));
      }
      history.replaceState(null, '', location.pathname);
      onJoined();
    } catch (e) {
      setError(errText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="join">
      <div className="logo">🏠💰</div>
      <h1>Ghar Budget</h1>
      <p className="muted">Family shopping list and monthly spending, in one place.</p>

      <div className="seg">
        <button className={mode === 'join' ? 'on' : ''} onClick={() => setMode('join')}>Join my family</button>
        <button className={mode === 'create' ? 'on' : ''} onClick={() => setMode('create')}>Start a new family</button>
      </div>

      {mode === 'join' ? (
        <label>Family code
          <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="e.g. 7F3A9C" autoCapitalize="characters" />
        </label>
      ) : (
        <label>Family name
          <input value={family} onChange={(e) => setFamily(e.target.value)} placeholder="e.g. Khan Family" />
        </label>
      )}
      <label>Your name
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Ammi, Abbu, Ali" />
      </label>
      <label>4-number PIN
        <input value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))} inputMode="numeric" type="password" placeholder="••••" />
      </label>
      <p className="hint">
        {mode === 'join'
          ? 'New here? Pick any PIN. Already joined on another phone? Use the same name and PIN.'
          : 'You will be the admin. You can share the family code with everyone after this.'}
      </p>
      {error && <p className="error">{error}</p>}
      <button className="btn primary big" disabled={busy} onClick={submit}>
        {busy ? 'Please wait…' : mode === 'join' ? 'Join' : 'Create family'}
      </button>
    </div>
  );
}
