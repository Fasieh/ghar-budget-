import { useCallback, useEffect, useState } from 'react';
import { configured, errText, monthKey, supabase, MEMBER_COLS, type Member } from './lib/supabase';
import { useFamily } from './lib/useFamily';
import Join from './screens/Join';
import ListScreen from './screens/ListScreen';
import SpeakScreen from './screens/SpeakScreen';
import MonthScreen from './screens/MonthScreen';
import Settings from './screens/Settings';

type Tab = 'list' | 'speak' | 'month';

export default function App() {
  const [me, setMe] = useState<Member | null | undefined>(undefined); // undefined = loading
  const [bootError, setBootError] = useState<string | null>(null);

  const loadMe = useCallback(async () => {
    setBootError(null);
    try {
      let { data } = await supabase.auth.getSession();
      if (!data.session) {
        const r = await supabase.auth.signInAnonymously();
        if (r.error) throw r.error;
        data = { session: r.data.session };
      }
      const uid = data.session!.user.id;
      const { data: m, error } = await supabase.from('members').select(MEMBER_COLS).eq('user_id', uid).maybeSingle();
      if (error) throw error;
      setMe((m as Member) ?? null);
    } catch (e) {
      setBootError(errText(e));
      setMe(null);
    }
  }, []);

  useEffect(() => {
    if (configured) loadMe();
  }, [loadMe]);

  if (!configured) {
    return (
      <div className="center-page">
        <h1>Almost there</h1>
        <p>The app is not connected to its database yet. Follow step 3 in the setup guide (README) to add the Supabase keys.</p>
      </div>
    );
  }
  if (me === undefined) return <div className="center-page"><div className="spinner" /></div>;
  if (bootError) {
    return (
      <div className="center-page">
        <h1>Can't connect</h1>
        <p className="error">{bootError}</p>
        <button className="btn primary big" onClick={loadMe}>Try again</button>
      </div>
    );
  }
  if (!me) return <Join onJoined={loadMe} />;
  return <Home me={me} onLeft={loadMe} />;
}

function Home({ me, onLeft }: { me: Member; onLeft: () => void }) {
  const [tab, setTab] = useState<Tab>('speak');
  const [month, setMonth] = useState(monthKey());
  const [showSettings, setShowSettings] = useState(false);
  const family = useFamily(me, month);
  const myRole = family.members.find((m) => m.id === me.id)?.role ?? me.role;
  const needed = family.list.filter((i) => i.status === 'needed').length;

  return (
    <div className="app">
      <header className="top">
        <div>
          <div className="family-name">{family.household?.name ?? 'Family'}</div>
          <div className="hello">Hi {me.name}{myRole === 'admin' ? ' · Admin' : ''}</div>
        </div>
        <button className="icon-btn" aria-label="Settings" onClick={() => setShowSettings(true)}>⚙️</button>
      </header>

      {family.error && (
        <div className="banner error" onClick={() => family.setError(null)}>{family.error} (tap to hide)</div>
      )}

      <main>
        {tab === 'list' && <ListScreen family={family} />}
        {tab === 'speak' && <SpeakScreen family={family} onOpenList={() => setTab('list')} />}
        {tab === 'month' && <MonthScreen family={family} month={month} setMonth={setMonth} />}
      </main>

      <nav className="tabs">
        <button className={tab === 'list' ? 'on' : ''} onClick={() => setTab('list')}>
          <span className="tab-icon">📝{needed > 0 && <b className="badge">{needed}</b>}</span>List
        </button>
        <button className={`speak-tab ${tab === 'speak' ? 'on' : ''}`} onClick={() => setTab('speak')}>
          <span className="tab-icon">🎤</span>Speak
        </button>
        <button className={tab === 'month' ? 'on' : ''} onClick={() => setTab('month')}>
          <span className="tab-icon">📊</span>Month
        </button>
      </nav>

      {showSettings && (
        <Settings family={family} isAdmin={myRole === 'admin'} onClose={() => setShowSettings(false)} onLeft={onLeft} />
      )}
    </div>
  );
}
