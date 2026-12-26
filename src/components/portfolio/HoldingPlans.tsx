'use client';

import { refusedPaste } from '@/lib/pasted-number';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Action, SourceLine } from '@/components/ScreenKit';
import { holdInView } from '@/components/hold-in-view';
import { Sheet, compactFieldClass, fieldLabelClass } from '@/components/ScreenKitForms';
import { formatSharePrice } from '@/lib/format';
import { currencyOf } from '@/lib/portfolio-totals';
import { howItWorks } from '@/lib/how-it-works-links';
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

// The kit's box, 16px so iOS does not zoom the page when it takes focus. What is typed reads at the body weight.
const field = `${compactFieldClass} !font-normal`;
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
  sheet,
}: {
  holdings: Held[];
  solo: boolean;
  todayIso: string;
  onRead?: (read: PlanRead) => void;
  splitHistory?: (symbol: string) => SplitHistory;
  /** Opens the editor for a holding from outside this panel; a new `n` asks again, and null closes it. */
  openRequest?: { symbol: string; n: number } | null;
  /** Show the one holding a row asked about, not every holding (the Portfolio row's Add plan). */
  only?: string | null;
  /**
   * Draws the editor as a sheet over the opened holding (portfolio-holding.html) and nothing on the page
   * but the line that says it saved. `onClose` runs when the reader saves or leaves.
   */
  sheet?: { symbol: string; title: string; onClose: () => void } | null;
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
  /** The editor is opening from a row above, which brings the whole panel into view: the first box does not move the page itself. */
  const fromRow = useRef(false);
  const [asked, setAsked] = useState(0);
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
    sheet?.onClose();
  }

  // Opening puts the keyboard in the first box; closing hands it back to the button that opened it.
  useEffect(() => {
    if (editingSymbol) {
      firstField.current?.focus({ preventScroll: fromRow.current });
    } else if (returnTo.current) {
      openers.current.get(returnTo.current)?.focus();
      returnTo.current = null;
    }
  }, [editingSymbol]);

  const requested = openRequest?.n;
  useEffect(() => {
    // What was typed goes with the request, or it would open again over the next holding.
    if (openRequest === null) setDraft(null);
    if (!openRequest || state !== 'ready' || !holdings.some((h) => h.symbol === openRequest.symbol)) return;
    open(openRequest.symbol);
    // As a sheet it is over the page, and there is nothing to bring into view.
    if (!sheet) {
      fromRow.current = true;
      setAsked((count) => count + 1);
    }
    // Only a new request opens the editor; the holdings and plans it reads are current when it fires.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requested, state]);

  // After the first box has its focus, which would end the hold: the panel is under the list, below cards that may still be filling in.
  useEffect(() => {
    fromRow.current = false;
    if (asked === 0 || !panel.current) return;
    return holdInView(panel.current, 'nearest');
  }, [asked]);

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

  // Before the browser draws: a saved plan is on its row the moment the sheet closes, never a moment later.
  useLayoutEffect(() => {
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

  /** The four boxes. In the sheet Save plan is the screen's gradient; in the panel Add holding keeps it. */
  const form = (draft: Draft, currency?: string) => {
    const { symbol } = draft;
    const money = currency ? <span className="sr-only"> ({currency})</span> : null;
    // The boxes are told apart by the holding's place, not its name: Vercel's page speeds send an element's id.
    const place = holdings.findIndex((holding) => holding.symbol === symbol);
    return (
      <form
        noValidate
        className="grid min-w-0 gap-[12px]"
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
          <label htmlFor={`plan-reason-${place}`} className={fieldLabelClass}>
            Why you own it
          </label>
          <textarea
            id={`plan-reason-${place}`}
            ref={firstField}
            className={`${field} block !h-auto min-h-11 py-[9px]`}
            // One line, as drawn, until there is more to read.
            rows={draft.reason.length > 34 || draft.reason.includes('\n') ? 3 : 1}
            maxLength={PLAN_REASON_MAX}
            aria-invalid={fieldErrors.reason ? true : undefined}
            aria-describedby={fieldErrors.reason ? `plan-reason-${place}-error` : undefined}
            value={draft.reason}
            onChange={(e) => setDraft({ ...draft, reason: e.target.value })}
          />
          {fieldErrors.reason && (
            <p id={`plan-reason-${place}-error`} role="alert" className={fieldError}>
              {fieldErrors.reason}
            </p>
          )}
        </div>
        <div className="grid grid-cols-2 items-start gap-[8px]">
          <div className="min-w-0">
            <label htmlFor={`plan-level-${place}`} className={fieldLabelClass}>
              Your level{money}
            </label>
            <input
              id={`plan-level-${place}`}
              className={field}
              type="number"
              inputMode="decimal"
              step="any"
              aria-invalid={fieldErrors.level ? true : undefined}
              aria-describedby={fieldErrors.level ? `plan-level-${place}-error` : undefined}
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
            {fieldErrors.level && (
              <p id={`plan-level-${place}-error`} role="alert" className={fieldError}>
                {fieldErrors.level}
              </p>
            )}
          </div>
          <div className="min-w-0">
            <label htmlFor={`plan-levelto-${place}`} className={fieldLabelClass}>
              Range to{money}
            </label>
            <input
              id={`plan-levelto-${place}`}
              className={field}
              type="number"
              inputMode="decimal"
              step="any"
              placeholder="Optional"
              aria-invalid={fieldErrors.levelTo ? true : undefined}
              aria-describedby={fieldErrors.levelTo ? `plan-levelto-${place}-error` : undefined}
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
            {fieldErrors.levelTo && (
              <p id={`plan-levelto-${place}-error`} role="alert" className={fieldError}>
                {fieldErrors.levelTo}
              </p>
            )}
          </div>
        </div>
        <div>
          <label htmlFor={`plan-review-${place}`} className={fieldLabelClass}>
            Review date
          </label>
          <input
            id={`plan-review-${place}`}
            className={field}
            type="date"
            min={todayIso || undefined}
            aria-invalid={fieldErrors.reviewDate ? true : undefined}
            aria-describedby={fieldErrors.reviewDate ? `plan-review-${place}-error` : undefined}
            value={draft.reviewDate}
            onChange={(e) => setDraft({ ...draft, reviewDate: e.target.value })}
          />
          {fieldErrors.reviewDate && (
            <p id={`plan-review-${place}-error`} role="alert" className={fieldError}>
              {fieldErrors.reviewDate}
            </p>
          )}
        </div>
        {error && (
          <p role="alert" className="text-xs text-negative">
            {error}
          </p>
        )}
        <Action wide type="submit" quiet={!sheet} disabled={saving}>Save plan</Action>
        <Action wide quiet onClick={() => close(symbol)}>Cancel</Action>
      </form>
    );
  };

  const held = [...new Map(holdings.map((h) => [h.symbol, h])).values()].filter((h) => !only || h.symbol === only);
  const title = only ? `Your plan for ${only}` : 'Your plan for each holding';

  if (sheet) {
    return (
      <>
        {!draft && saved?.symbol === sheet.symbol && <p role="status" className="px-1 text-sm text-ink-2">{saved.text}</p>}
        <Sheet open={draft !== null} title={sheet.title} onClose={() => draft && close(draft.symbol)}>
          {draft && form(draft, holdings.find((h) => h.symbol === draft.symbol)?.currency)}
          <div className="mt-[12px] text-center">
            <SourceLine words={deviceOnly ? 'Saved on this device only.' : 'Saved to your account.'} href={howItWorks('watchlistPortfolio')} />
          </div>
        </Sheet>
      </>
    );
  }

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
            const listed = currencyOf({ symbol, currency });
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
                    {plan.level !== null && !plan.levelTo && <p>Your level: {formatSharePrice(plan.level, listed)}</p>}
                    {plan.level !== null && plan.levelTo ? (
                      <p>
                        Your range: {formatSharePrice(Math.min(plan.level, plan.levelTo), listed)} to {formatSharePrice(Math.max(plan.level, plan.levelTo), listed)}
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
                {editing && draft && <div className="mt-2">{form(draft, currency)}</div>}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
