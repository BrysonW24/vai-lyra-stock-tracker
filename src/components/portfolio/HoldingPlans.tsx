'use client';

import { refusedPaste } from '@/lib/pasted-number';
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
  /** The optional other end of a range (row 359). */
  levelTo: string;
  reviewDate: string;
}

// 16px on a phone so iOS does not zoom the page when a box takes focus.
const field = 'mt-1 min-h-11 w-full rounded-cell border border-line bg-chrome px-2 py-2 text-base text-ink md:min-h-7 md:py-1.5 md:text-xs md:[@media(pointer:coarse)]:min-h-11';
const fieldError = 'mt-1 text-xs text-negative';

type FieldErrors = Partial<Record<'reason' | 'level' | 'levelTo' | 'reviewDate', string>>;

/** What is wrong with the draft, in the reader's words, or nothing. */
function check(draft: Draft, stored: HoldingPlan | undefined, todayIso: string, levelHalfTyped = false, levelToHalfTyped = false): FieldErrors {
  const errors: FieldErrors = {};
  const level = draft.level.trim();
  // A number box holds '' for a half-typed value such as "1e": that is not a blank level.
  if (levelHalfTyped && level === '') errors.level = 'Your level must be a price above 0. Finish the number, or clear the box for no level.';
  else if (level !== '' && !(Number(level) > 0)) errors.level = 'Your level must be a price above 0.';
  const levelTo = draft.levelTo.trim();
  if (levelToHalfTyped && levelTo === '') errors.levelTo = 'Finish the other end of your range, or clear the box to leave it empty.';
  else if (levelTo !== '') {
    if (!(Number(levelTo) > 0)) errors.levelTo = 'The other end of your range must be a price above 0.';
    else if (level === '') errors.levelTo = 'Add your level first, then the other end of the range.';
  }
  // A date already saved may stay; a new one has to be today or later.
  if (draft.reviewDate && todayIso && draft.reviewDate < todayIso && draft.reviewDate !== stored?.reviewDate) {
    errors.reviewDate = 'That review date has passed. Pick today or a later day.';
  }
  if (!stored && !draft.reason.trim() && level === '' && !draft.reviewDate) {
    errors.reason = 'Nothing to save yet. Fill in at least one box, or press Cancel.';
  }
  return errors;
}

/** "Why you own it, your level, your review date" for each holding - the person's own words. */
export function HoldingPlans({
  holdings,
  solo,
  todayIso,
  onRead,
  splitHistory,
  openRequest,
  only,
}: {
  holdings: Held[];
  solo: boolean;
  todayIso: string;
  onRead?: (read: PlanRead) => void;
  splitHistory?: (symbol: string) => SplitHistory;
  /** Opens the editor for a holding from outside this panel; a new `n` asks again. */
  openRequest?: { symbol: string; n: number } | null;
  /** Show the one holding a row asked about, not every holding (the Portfolio row's Add plan). */
  only?: string | null;
}) {
  const [plans, setPlans] = useState<Map<string, Stored>>(new Map());
  const [owner, setOwner] = useState<string | null>(null);
  const [deviceOnly, setDeviceOnly] = useState(solo);
  const [state, setState] = useState<'loading' | 'ready' | 'unreadable'>('loading');
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [saved, setSaved] = useState<{ symbol: string; text: string } | null>(null);
  const panel = useRef<HTMLElement>(null);
  const firstField = useRef<HTMLTextAreaElement>(null);
  const openers = useRef(new Map<string, HTMLButtonElement>());
  const returnTo = useRef<string | null>(null);
  const editingSymbol = draft?.symbol ?? null;
  const levelHalfTyped = useRef(false);
  const levelToHalfTyped = useRef(false);

  function open(symbol: string) {
    const plan = plans.get(symbol);
    setError(null);
    setFieldErrors({});
    setSaved(null);
    levelHalfTyped.current = false;
    levelToHalfTyped.current = false;
    setDraft({ symbol, reason: plan?.reason ?? '', level: plan?.level?.toString() ?? '', levelTo: plan?.levelTo?.toString() ?? '', reviewDate: plan?.reviewDate ?? '' });
  }

  function close(symbol: string) {
    returnTo.current = symbol;
    setDraft(null);
  }

  // Opening puts the keyboard in the first box; closing hands it back to the button that opened it.
  useEffect(() => {
    if (editingSymbol) {
      firstField.current?.focus();
    } else if (returnTo.current) {
      openers.current.get(returnTo.current)?.focus();
      returnTo.current = null;
    }
  }, [editingSymbol]);

  const requested = openRequest?.n;
  useEffect(() => {
    if (!openRequest || state !== 'ready' || !holdings.some((h) => h.symbol === openRequest.symbol)) return;
    open(openRequest.symbol);
    panel.current?.scrollIntoView?.({ block: 'nearest' });
    // Only a new request opens the editor; the holdings and plans it reads are current when it fires.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requested, state]);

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

  async function save(next: Draft) {
    const plan = normalisePlan(next);
    if (!plan) return;
    const wrong = check(next, plans.get(next.symbol), todayIso, levelHalfTyped.current, levelToHalfTyped.current);
    setFieldErrors(wrong);
    if (Object.keys(wrong).length > 0) return;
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
      setSaved({ symbol: plan.symbol, text: isBlank(plan) ? 'Plan removed.' : account ? 'Plan saved to your account.' : 'Plan saved on this device.' });
      close(plan.symbol);
    } catch {
      setError('Could not save your plan. Try again.');
    } finally {
      setSaving(false);
    }
  }

  const held = [...new Map(holdings.map((h) => [h.symbol, h])).values()].filter((h) => !only || h.symbol === only);
  const title = only ? `Your plan for ${only}` : 'Your plan for each holding';

  return (
    <section ref={panel} className="terminal-panel scroll-mt-24 rounded-panel p-3" aria-label={title}>
      <h2 className="text-sm font-semibold uppercase tracking-[0.14em] text-ink-title">{title}</h2>
      {/* Never a bare heading: while the plans load the card says so. */}
      {state === 'loading' && <p className="mt-2 text-xs text-ink-3">Reading your saved plans.</p>}
      {state === 'unreadable' && <p className="mt-2 text-xs text-negative">Could not load your saved plans. Reload to try again.</p>}
      {state === 'ready' && (deviceOnly || [...plans.values()].some((p) => p.onDevice)) && (
        <p className="mt-1 text-[11px] max-md:text-xs text-ink-3">{deviceOnly ? 'Saved on this device only.' : 'Plans marked "this device" are saved on this device only.'}</p>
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
                      ref={(node) => {
                        if (node) openers.current.set(symbol, node);
                        else openers.current.delete(symbol);
                      }}
                      className="min-h-11 min-w-11 rounded-cell px-2 text-sm font-semibold text-accent underline-offset-2 hover:underline md:min-h-7 md:[@media(pointer:coarse)]:min-h-11 md:text-xs"
                      aria-label={`${plan ? 'Edit' : 'Add'} plan for ${symbol}`}
                      onClick={() => open(symbol)}
                    >
                      {plan ? 'Edit' : 'Add plan'}
                    </button>
                  )}
                </div>
                {!editing && plan && (
                  <div className="mt-1 space-y-0.5 text-xs leading-5 text-ink-2">
                    {plan.reason && <p className="whitespace-pre-wrap break-words">{plan.reason}</p>}
                    {plan.level !== null && !plan.levelTo && <p>Your level: {formatCurrency(plan.level, currency)}</p>}
                    {plan.level !== null && plan.levelTo ? (
                      <p>
                        Your range: {formatCurrency(Math.min(plan.level, plan.levelTo), currency)} to {formatCurrency(Math.max(plan.level, plan.levelTo), currency)}
                      </p>
                    ) : null}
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
                {!editing && saved?.symbol === symbol && (
                  <p role="status" className="mt-1 text-xs text-positive">
                    {saved.text}
                  </p>
                )}
                {editing && draft && (
                  <form
                    noValidate
                    className="mt-2 space-y-3"
                    aria-label={`Plan for ${symbol}`}
                    onKeyDown={(event) => {
                      if (event.key !== 'Escape') return;
                      event.stopPropagation();
                      close(symbol);
                    }}
                    onSubmit={(event) => {
                      event.preventDefault();
                      void save(draft);
                    }}
                  >
                    <div>
                      <label htmlFor={`plan-reason-${symbol}`} className="block text-xs text-ink-2">
                        Why you own it
                      </label>
                      <textarea
                        id={`plan-reason-${symbol}`}
                        ref={firstField}
                        className={field}
                        rows={3}
                        maxLength={PLAN_REASON_MAX}
                        aria-invalid={fieldErrors.reason ? true : undefined}
                        aria-describedby={fieldErrors.reason ? `plan-reason-${symbol}-error` : undefined}
                        value={draft.reason}
                        onChange={(e) => setDraft({ ...draft, reason: e.target.value })}
                      />
                      {fieldErrors.reason && (
                        <p id={`plan-reason-${symbol}-error`} role="alert" className={fieldError}>
                          {fieldErrors.reason}
                        </p>
                      )}
                    </div>
                    <div>
                      <label htmlFor={`plan-level-${symbol}`} className="block text-xs text-ink-2">
                        Your level{currency ? ` (${currency})` : ''}
                      </label>
                      <input
                        id={`plan-level-${symbol}`}
                        className={field}
                        type="number"
                        inputMode="decimal"
                        step="any"
                        aria-invalid={fieldErrors.level ? true : undefined}
                        aria-describedby={`plan-level-${symbol}-${fieldErrors.level ? 'error' : 'hint'}`}
                        value={draft.level}
                        onPaste={(e) => {
                          const note = refusedPaste(e);
                          if (note) setFieldErrors((prev) => ({ ...prev, level: note }));
                        }}
                        onChange={(e) => {
                          levelHalfTyped.current = e.target.validity?.badInput === true;
                          setFieldErrors((prev) => ({ ...prev, level: undefined }));
                          setDraft({ ...draft, level: e.target.value });
                        }}
                      />
                      {fieldErrors.level ? (
                        <p id={`plan-level-${symbol}-error`} role="alert" className={fieldError}>
                          {fieldErrors.level}
                        </p>
                      ) : (
                        <p id={`plan-level-${symbol}-hint`} className="mt-1 text-xs text-ink-3">
                          The price where you would look at it again.
                        </p>
                      )}
                    </div>
                    <div>
                      <label htmlFor={`plan-levelto-${symbol}`} className="block text-xs text-ink-2">
                        Other end of your range{currency ? ` (${currency})` : ''} (optional)
                      </label>
                      <input
                        id={`plan-levelto-${symbol}`}
                        className={field}
                        type="number"
                        inputMode="decimal"
                        step="any"
                        aria-invalid={fieldErrors.levelTo ? true : undefined}
                        value={draft.levelTo}
                        onPaste={(e) => {
                          const note = refusedPaste(e);
                          if (note) setFieldErrors((prev) => ({ ...prev, levelTo: note }));
                        }}
                        onChange={(e) => {
                          levelToHalfTyped.current = e.target.validity?.badInput === true;
                          setFieldErrors((prev) => ({ ...prev, levelTo: undefined }));
                          setDraft({ ...draft, levelTo: e.target.value });
                        }}
                      />
                      {fieldErrors.levelTo ? (
                        <p role="alert" className={fieldError}>
                          {fieldErrors.levelTo}
                        </p>
                      ) : (
                        <p className="mt-1 text-xs text-ink-3">Leave empty for a single level. With both, the card says if the price is inside the range.</p>
                      )}
                    </div>
                    <div>
                      <label htmlFor={`plan-review-${symbol}`} className="block text-xs text-ink-2">
                        Review date
                      </label>
                      <input
                        id={`plan-review-${symbol}`}
                        className={field}
                        type="date"
                        min={todayIso || undefined}
                        aria-invalid={fieldErrors.reviewDate ? true : undefined}
                        aria-describedby={fieldErrors.reviewDate ? `plan-review-${symbol}-error` : undefined}
                        value={draft.reviewDate}
                        onChange={(e) => setDraft({ ...draft, reviewDate: e.target.value })}
                      />
                      {fieldErrors.reviewDate && (
                        <p id={`plan-review-${symbol}-error`} role="alert" className={fieldError}>
                          {fieldErrors.reviewDate}
                        </p>
                      )}
                    </div>
                    {error && (
                      <p role="alert" className="text-xs text-negative">
                        {error}
                      </p>
                    )}
                    <div className="flex items-center gap-2">
                      <button type="submit" disabled={saving} className="min-h-11 rounded-cell border border-line-strong bg-panel px-4 text-sm font-semibold text-ink-title transition hover:border-accent hover:text-accent disabled:opacity-40 md:min-h-7 md:[@media(pointer:coarse)]:min-h-11 md:text-xs">
                        Save plan
                      </button>
                      <button type="button" className="min-h-11 rounded-cell px-3 text-sm text-ink-2 underline-offset-2 hover:underline md:min-h-7 md:[@media(pointer:coarse)]:min-h-11 md:text-xs" onClick={() => close(symbol)}>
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
