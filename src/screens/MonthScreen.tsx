import { useState } from 'react';
import { iconFor } from '../lib/categories';
import { errText, monthKey, rs, supabase } from '../lib/supabase';
import type { Family } from '../lib/useFamily';

export function BudgetBar({ spent, budget, compact, projected }: { spent: number; budget: number; compact?: boolean; projected?: number | null }) {
  if (!budget) {
    return (
      <div className={`budget ${compact ? 'compact' : ''}`}>
        <div className="budget-top"><span>Spent this month</span><b>{rs(spent)}</b></div>
        {!compact && <p className="hint">Admin can set a monthly budget in ⚙️ Settings.</p>}
      </div>
    );
  }
  const pct = Math.min(100, (spent / budget) * 100);
  const left = budget - spent;
  const level = pct >= 100 ? 'over' : pct >= 80 ? 'warn' : 'ok';
  return (
    <div className={`budget ${compact ? 'compact' : ''} ${level}`}>
      <div className="budget-top">
        <span>{left >= 0 ? `${rs(left)} left` : `${rs(-left)} over budget`}</span>
        <b>{rs(spent)} / {rs(budget)}</b>
      </div>
      <div className="bar"><div className="fill" style={{ width: `${pct}%` }} /></div>
      {level === 'warn' && <p className="warn">⚠️ {Math.round(pct)}% of the budget is used.</p>}
      {projected != null && (
        <p className={projected > budget ? 'warn' : 'hint'}>
          At this speed the month ends near {rs(projected)}{projected > budget ? `, which is ${rs(projected - budget)} over` : ''}.
        </p>
      )}
    </div>
  );
}

const monthLabel = (key: string) => {
  const [y, m] = key.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
};
const shift = (key: string, by: number) => {
  const [y, m] = key.split('-').map(Number);
  return monthKey(new Date(y, m - 1 + by, 1));
};

export default function MonthScreen({ family, month, setMonth }: { family: Family; month: string; setMonth: (m: string) => void }) {
  const { purchases, household, nameOf, me, members } = family;
  const [open, setOpen] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const isAdmin = members.find((m) => m.id === me.id)?.role === 'admin';

  const spent = purchases.reduce((a, p) => a + p.total, 0);
  const budget = household?.monthly_budget ?? 0;

  // Month-end projection. Bills and fees are paid once a month, so they are counted as-is;
  // only day-to-day spending is extrapolated from its daily rate. Needs 5+ days of data to be worth showing.
  const now = new Date();
  const isThisMonth = month === monthKey(now);
  const daysIn = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const ONCE_A_MONTH = new Set(['Utilities', 'School']);
  const fixed = purchases.filter((p) => ONCE_A_MONTH.has(p.category)).reduce((a, p) => a + p.total, 0);
  const projected =
    isThisMonth && now.getDate() >= 5 && now.getDate() < daysIn ? fixed + ((spent - fixed) / now.getDate()) * daysIn : null;

  const byCat = new Map<string, number>();
  const byPerson = new Map<string, number>();
  for (const p of purchases) {
    byCat.set(p.category, (byCat.get(p.category) ?? 0) + p.total);
    byPerson.set(p.paid_by, (byPerson.get(p.paid_by) ?? 0) + p.total);
  }
  const cats = [...byCat.entries()].sort((a, b) => b[1] - a[1]);
  const people = [...byPerson.entries()].sort((a, b) => b[1] - a[1]);
  const maxCat = cats[0]?.[1] ?? 1;

  const del = async (id: string) => {
    if (!confirm('Delete this entry? This cannot be undone.')) return;
    const { error } = await supabase.from('purchases').delete().eq('id', id);
    if (error) setError(errText(error));
    family.loadPurchases();
  };

  return (
    <div className="month">
      <div className="month-nav">
        <button className="icon-btn" onClick={() => setMonth(shift(month, -1))} aria-label="Previous month">◀</button>
        <h2>{monthLabel(month)}</h2>
        <button className="icon-btn" onClick={() => setMonth(shift(month, 1))} disabled={isThisMonth} aria-label="Next month">▶</button>
      </div>

      <BudgetBar spent={spent} budget={isThisMonth ? budget : 0} projected={projected} />
      {error && <p className="error">{error}</p>}

      {purchases.length === 0 ? (
        <div className="empty">No spending recorded for this month.</div>
      ) : (
        <>
          <div className="card">
            <div className="field-label">By category</div>
            {cats.map(([c, v]) => (
              <div key={c} className="hbar">
                <span className="hbar-label">{iconFor(c)} {c}</span>
                <span className="hbar-track"><span className="hbar-fill" style={{ width: `${(v / maxCat) * 100}%` }} /></span>
                <span className="hbar-val">{rs(v)} <small>{Math.round((v / spent) * 100)}%</small></span>
              </div>
            ))}
          </div>

          <div className="card">
            <div className="field-label">Who paid</div>
            {people.map(([id, v]) => (
              <div key={id} className="recent-row"><span>{nameOf(id)}</span><b>{rs(v)}</b></div>
            ))}
          </div>

          <div className="field-label">All entries ({purchases.length})</div>
          {purchases.map((p) => (
            <div key={p.id} className="entry" onClick={() => setOpen(open === p.id ? null : p.id)}>
              <div className="entry-top">
                <span className="entry-icon">{iconFor(p.category)}</span>
                <span className="entry-main">
                  <span className="li-name">{p.purchase_items?.length ? p.purchase_items.map((i) => i.name).join(', ') : p.category}</span>
                  <span className="li-sub">{new Date(p.bought_on).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} · {nameOf(p.paid_by)}</span>
                </span>
                <b>{rs(p.total)}</b>
              </div>
              {open === p.id && (
                <div className="entry-detail">
                  {p.purchase_items?.map((i) => (
                    <div key={i.id} className="recent-row">
                      <span>{i.name}{i.qty ? ` · ${i.qty}` : ''}</span><span>{i.price != null ? rs(Number(i.price)) : ''}</span>
                    </div>
                  ))}
                  {p.transcript && <p className="heard">🎤 “{p.transcript}”</p>}
                  {p.created_by !== p.paid_by && <p className="hint">Entered by {nameOf(p.created_by)}</p>}
                  {(p.created_by === me.id || isAdmin) && (
                    <button className="btn danger" onClick={(e) => { e.stopPropagation(); del(p.id); }}>🗑 Delete entry</button>
                  )}
                </div>
              )}
            </div>
          ))}
        </>
      )}
    </div>
  );
}
