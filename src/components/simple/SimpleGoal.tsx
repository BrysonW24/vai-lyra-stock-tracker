'use client';

import Link from 'next/link';
import { Flag } from 'lucide-react';
import type { GoalProgress } from '@/lib/goal';
import type { PortfolioAction } from '@/lib/portfolio-actions';
import { Action, RowActions, TextAction, kitLabelClass } from '@/components/ScreenKit';
import { TextField } from '@/components/ScreenKitForms';
import { SimpleSection } from '@/components/simple/SimpleSection';
import { DataMark } from '@/components/phone/DataLabel';
import { useGoalTarget } from '@/components/GoalTargetEditor';
import { formatWholeCurrency } from '@/lib/format';
import { currencyWord, moneyNamed } from '@/lib/money-named';

/** The flags on the book that stay in sight on Home: a broken setup, and a holding past its loss line. */
export function flagsInSight(actions: PortfolioAction[]): PortfolioAction[] {
  return actions.filter((action) => action.urgency === 'exit' || action.urgency === 'urgent');
}

function GoalEditor({ currentTarget, startOpen }: { currentTarget: number | null; startOpen: boolean }) {
  const { open, setOpen, value, edit, saving, error, submit } = useGoalTarget(currentTarget, startOpen);
  if (!open) {
    return (
      <RowActions>
        <TextAction label={currentTarget ? 'Change goal' : 'Set a goal'} onClick={() => setOpen(true)} />
      </RowActions>
    );
  }
  return (
    <form
      className="mt-1 grid gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        void submit(false);
      }}
    >
      <TextField label="Your goal amount" value={value} onChange={edit} inputMode="decimal" placeholder="e.g. 50000" error={error ?? undefined} compact />
      <RowActions>
        <Action type="submit" disabled={saving}>
          {saving ? 'Saving' : 'Save'}
        </Action>
        {currentTarget ? <TextAction label="Clear goal" onClick={() => void submit(true)} disabled={saving} /> : null}
        <TextAction label="Cancel" onClick={() => setOpen(false)} disabled={saving} />
      </RowActions>
    </form>
  );
}

/**
 * "Your goal and cash" on Home, as home-widgets-money.html draws it: how far the book is towards the
 * reader's own goal, the book and the cash free, and a blue bar (progress is neither up nor down).
 * The goal is set and changed in the card itself, so the card has no arrow; "/?goal=1" opens it with
 * the editor open. A broken setup or a holding past its loss line stays listed under it.
 */
export function SimpleGoal({
  goal,
  actions,
  currency,
  bookValue,
  cash,
  totalsNote = null,
  accountCurrency = null,
  currentTarget = null,
  canSetTarget = false,
  noTarget,
  isEmptyState = false,
  editing = false,
  sample = false,
}: {
  goal: GoalProgress;
  actions: PortfolioAction[];
  /** The currency the book total is in. */
  currency: string;
  /** The book's holdings, priced, in `currency`; cash not included. */
  bookValue: number;
  /** Cash the reader saved as free, in `currency`. */
  cash: number;
  /** What the totals leave out (other currencies, unpriced holdings). */
  totalsNote?: string | null;
  /** The account's own currency: when the book is in another, every figure names its currency. */
  accountCurrency?: string | null;
  currentTarget?: number | null;
  canSetTarget?: boolean;
  /** Why no goal can be set here: signed out it needs an account; Solo keeps none. */
  noTarget?: 'signed-out' | 'solo';
  /** Nothing saved yet: no holdings and no cash. */
  isEmptyState?: boolean;
  /** Asked for by "/?goal=1": the editor starts open. */
  editing?: boolean;
  sample?: boolean;
}) {
  const otherCurrency = accountCurrency !== null && accountCurrency !== currency;
  const money = (value: number) => (otherCurrency ? moneyNamed(value, currency) : formatWholeCurrency(value, currency));
  const noGoal = goal.targetIsMilestone;
  const flags = flagsInSight(actions);
  const bookLine = cash > 0 ? `${money(bookValue)} in your book · ${money(cash)} cash free` : `${money(bookValue)} in your book`;

  return (
    // id="goal": where the goal-pace action and the /goal reply on Telegram send a reader ("/?goal=1#goal").
    <div id="goal" className="scroll-mt-20">
      <SimpleSection
        title="Your goal and cash"
        icon={Flag}
        sub={noGoal ? 'No goal set' : `Towards ${money(goal.target)}`}
        label={sample ? <DataMark kind="sample" /> : undefined}
      >
        <div className="grid gap-2 py-1">
          {!noGoal && !isEmptyState ? (
            <>
              <p className="text-[28px] font-semibold leading-none tabular-nums text-ink">{goal.progressPct}%</p>
              <div
                role="progressbar"
                aria-label="Towards your goal"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={goal.progressPct}
                className="h-2 overflow-hidden rounded-full bg-well"
              >
                <div className="h-full rounded-full bg-blue" style={{ width: `${Math.min(100, Math.max(0, goal.progressPct))}%` }} />
              </div>
            </>
          ) : null}
          {isEmptyState ? (
            <p className="text-sub text-ink-2">Nothing saved yet.</p>
          ) : (
            <p className="text-sub text-ink-2">{bookLine}</p>
          )}
          {totalsNote ? <p className="text-xs text-ink-2">{totalsNote}</p> : null}
          {otherCurrency ? (
            <div data-currency-note className="text-xs text-ink-2">
              <p>Shown in {currencyWord(currency)}, the currency of these holdings.</p>
              <p>Your account currency is {currencyWord(accountCurrency)}; this total is not converted.</p>
            </div>
          ) : null}
          {canSetTarget ? <GoalEditor currentTarget={currentTarget} startOpen={editing} /> : null}
          {!canSetTarget && noTarget === 'signed-out' ? (
            <RowActions>
              <TextAction label="Sign in to set a goal" href="/auth/login" />
            </RowActions>
          ) : null}
          {!canSetTarget && noTarget === 'solo' ? <p data-no-target className="text-xs text-ink-2">Solo keeps no goal.</p> : null}
          {isEmptyState ? (
            <RowActions>
              <TextAction label="Add holdings and cash" href="/onboarding?replay=1" />
            </RowActions>
          ) : null}
        </div>
        {flags.length > 0 ? (
          <div className="border-t border-line pt-2">
            <p className={kitLabelClass}>Flagged on your book</p>
            <ul>
              {flags.map((flag) => {
                const body = (
                  <>
                    <span className="block text-sub font-semibold text-ink">{flag.title}</span>
                    <span className="block text-xs text-ink-2">{flag.detail}</span>
                  </>
                );
                return (
                  <li key={flag.id} className="border-b border-line py-2 last:border-b-0">
                    {flag.href ? (
                      <Link prefetch={false} href={flag.href} className="block min-h-11 hover:underline">
                        {body}
                      </Link>
                    ) : (
                      body
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        ) : null}
      </SimpleSection>
    </div>
  );
}
