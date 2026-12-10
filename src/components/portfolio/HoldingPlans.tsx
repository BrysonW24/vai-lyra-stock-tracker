'use client';

import { useEffect, useRef, useState } from 'react';
import { formatCurrency } from '@/lib/format';
import { readLevel, type SplitHistory } from '@/lib/level-splits';
import { isBlank, loadDevicePlans, normalisePlan, PLAN_REASON_MAX, datedLevel, saveDevicePlan, type HoldingPlan, type PlanRead } from '@/lib/holding-plans';

interface Held {
  symbol: string;
  currency?: string;
}

type Stored = HoldingPlan & { onDevice: boolean };

interface Draft {
  symbol: string;
  reason: string;
  level: string;
  reviewDate: string;
}

const field = 'w-full rounded-cell border border-line bg-chrome px-2 py-1.5 text-xs text-ink';

/** "Why you own it, your level, your review date" for each holding - the person's own words. */
export function HoldingPlans({
  holdings,
  solo,
  todayIso,
  onRead,
  splitHistory,
}: {
  holdings: Held[];
  solo: boolean;
  todayIso: string;
  onRead?: (read: PlanRead) => void;
  splitHistory?: (symbol: string) => SplitHistory;
}) {
  const [plans, setPlans] = useState<Map<string, Stored>>(new Map());
  const [owner, setOwner] = useState<string | null>(null);
  const [deviceOnly, setDeviceOnly] = useState(solo);
  const [state, setState] = useState<'loading' | 'ready' | 'unreadable'>('loading');
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // A number box holds '' for a half-typed value such as "1e" (validity.badInput): not a blank, so not "no level".
  const levelBad = useRef(false);

  useEffect(() => {
    let live = true;
    const show = (who: string | null, account: HoldingPlan[]) => {
      const merged = new Map<string, Stored>(loadDevicePlans(who).map((plan) => [plan.symbol, { ...plan, onDevice: true }]));
      for (const plan of account) merged.set(plan.symbol, { ...plan, onDevice: false });
      setOwner(who);
      setPlans(merged);
      setState('ready');
    };
    if (solo) {
      show(null, []);
      return;
    }
    fetch('/api/portfolio/plans')
      .then(async (res) => (await res.json()) as { ok: boolean; account?: boolean; owner: string | null; plans?: HoldingPlan[] })
      .then((body) => {
        if (!live) return;
        if (!body.ok) return setState('unreadable');
        setDeviceOnly(!body.account);
        show(body.owner, body.plans ?? []);
      })
      .catch(() => live && setState('unreadable'));
    return () => {
      live = false;
    };
  }, [solo]);

  useEffect(() => {
    onRead?.({ state, plans });
  }, [state, plans, onRead]);

  // The form is noValidate: the browser's own min="0" check would stop the submit and show its own bubble, so this sentence never appeared.
  async function save(next: Draft) {
    // A level that is not a number above 0 is refused in words, never quietly dropped (it used to save
    // as no level, so -5 looked like a button that did nothing).
    const typedLevel = next.level.trim();
    if (levelBad.current || (typedLevel !== '' && !(Number.isFinite(Number(typedLevel)) && Number(typedLevel) > 0))) {
      setError('Level must be more than 0. Leave it empty for no level.');
      return;
    }
    const plan = normalisePlan(next);
    if (!plan) return;
    setSaving(true);
    setError(null);
    try {
      let account = false;
      if (!solo) {
        const res = await fetch('/api/portfolio/plans', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(plan) });
        const body = (await res.json()) as { ok: boolean; account?: boolean; error?: string };
        if (!body.ok) return setError(body.error ?? 'Could not save your plan. Try again.');
        account = Boolean(body.account);
        setDeviceOnly(!account);
      }
      // Once the account holds it, the device copy is cleared so the two cannot disagree.
      if (!saveDevicePlan(owner, account ? { symbol: plan.symbol, reason: '', level: null, reviewDate: null } : plan) && !account) {
        return setError('This browser would not save your plan.');
      }
      setPlans((current) => {
        const updated = new Map(current);
        if (isBlank(plan)) updated.delete(plan.symbol);
        // The account has no day for a level (nothing records when it changed), so it stays undated;
        // the device keeps the date of an unchanged level.
        else {
          const dated = account ? { ...plan, levelSetAt: undefined } : datedLevel(plan, current.get(plan.symbol));
          updated.set(plan.symbol, { ...dated, onDevice: !account });
        }
        return updated;
      });
      setDraft(null);
    } catch {
      setError('Could not save your plan. Try again.');
    } finally {
      setSaving(false);
    }
  }

  const held = [...new Map(holdings.map((h) => [h.symbol, h])).values()];

  return (
    <section className="terminal-panel rounded-panel p-3" aria-label="Your plan for each holding">
      <h2 className="text-sm font-semibold uppercase tracking-[0.14em] text-ink-title">Your plan for each holding</h2>
      {state === 'unreadable' && <p className="mt-2 text-xs text-negative">Could not load your saved plans. Reload to try again.</p>}
      {state === 'ready' && (deviceOnly || [...plans.values()].some((p) => p.onDevice)) && (
        <p className="mt-1 text-[11px] text-ink-3">{deviceOnly ? 'Saved on this device only.' : 'Plans marked "this device" are saved on this device only.'}</p>
      )}
      {state === 'ready' && (
        <div className="mt-3 space-y-3">
          {held.map(({ symbol, currency }) => {
            const plan = plans.get(symbol);
            const editing = draft?.symbol === symbol;
            return (
              <div className="border-b border-line pb-3 last:border-b-0 last:pb-0" key={symbol}>
                <div className="flex items-center justify-between gap-2 font-mono text-xs">
                  <span className="font-semibold text-ink">
                    {symbol}
                    {plan?.onDevice && !deviceOnly ? <span className="ml-1 font-normal text-ink-3">this device</span> : null}
                  </span>
                  {!editing && (
                    <button
                      type="button"
                      className="min-h-8 text-accent"
                      aria-label={`${plan ? 'Edit' : 'Add'} plan for ${symbol}`}
                      onClick={() => {
                        setError(null);
                        levelBad.current = false;
                        setDraft({ symbol, reason: plan?.reason ?? '', level: plan?.level?.toString() ?? '', reviewDate: plan?.reviewDate ?? '' });
                      }}
                    >
                      {plan ? 'Edit' : 'Add plan'}
                    </button>
                  )}
                </div>
                {!editing && plan && (
                  <div className="mt-1 space-y-0.5 text-xs leading-5 text-ink-2">
                    {plan.reason && <p className="whitespace-pre-wrap break-words">{plan.reason}</p>}
                    {plan.level !== null && <p>Your level: {formatCurrency(plan.level, currency)}</p>}
                    {plan.level !== null && splitHistory && (
                      <p className="text-sm text-accent empty:hidden">{readLevel(symbol, plan.level, plan.levelSetAt, splitHistory(symbol)).note}</p>
                    )}
                    {plan.reviewDate && (
                      <p className={todayIso && plan.reviewDate <= todayIso ? 'text-accent' : undefined}>
                        Review date: {plan.reviewDate}
                        {todayIso && plan.reviewDate <= todayIso ? ' - reached' : ''}
                      </p>
                    )}
                  </div>
                )}
                {editing && draft && (
                  <form
                    noValidate
                    className="mt-2 space-y-2"
                    onSubmit={(event) => {
                      event.preventDefault();
                      void save(draft);
                    }}
                  >
                    <label className="block text-[11px] text-ink-3">
                      Why you own it
                      <textarea className={field} rows={3} maxLength={PLAN_REASON_MAX} value={draft.reason} onChange={(e) => setDraft({ ...draft, reason: e.target.value })} />
                    </label>
                    <label className="block text-[11px] text-ink-3">
                      Your level (price)
                      <input className={field} type="number" inputMode="decimal" min="0" step="any" value={draft.level} onChange={(e) => {
                        levelBad.current = e.target.validity?.badInput === true;
                        setDraft({ ...draft, level: e.target.value });
                      }} />
                    </label>
                    <label className="block text-[11px] text-ink-3">
                      Review date
                      <input className={field} type="date" value={draft.reviewDate} onChange={(e) => setDraft({ ...draft, reviewDate: e.target.value })} />
                    </label>
                    {error && <p role="alert" className="text-[11px] text-negative">{error}</p>}
                    <div className="flex gap-4 text-xs">
                      <button type="submit" disabled={saving} className="min-h-[44px] min-w-[44px] font-semibold text-accent disabled:opacity-40">
                        Save plan
                      </button>
                      <button type="button" className="min-h-[44px] min-w-[44px] text-ink-3" onClick={() => setDraft(null)}>
                        Cancel
                      </button>
                    </div>
                  </form>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
