'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Flag } from 'lucide-react';
import type { GoalProgress } from '@/lib/goal';
import type { PortfolioAction } from '@/lib/portfolio-actions';
import { Action, Notice, RowActions, TextAction, kitLabelClass } from '@/components/ScreenKit';
import { useDirectCalls } from '@/components/DirectCalls';
import { useGradientTaken } from '@/components/GradientTaken';
import { useHomeCards } from '@/components/HomeCard';
import { Segmented, TextField } from '@/components/ScreenKitForms';
import { HomeRoad } from '@/components/goal/HomeRoad';
import { GoalColourNote } from '@/components/goal/GoalColourNote';
import { MonthlyQuestion } from '@/components/goal/MonthlyQuestion';
import { NoGoalYet } from '@/components/goal/NoGoal';
import { TryAgain } from '@/components/TryAgain';
import { PathBar } from '@/components/goal/PathBar';
import type { GoalCardPlan } from '@/lib/goal-now';
import { SimpleSection } from '@/components/simple/SimpleSection';
import { DataMark } from '@/components/phone/DataLabel';
import { useGoalTarget } from '@/components/GoalTargetEditor';
import { formatWholeCurrency } from '@/lib/format';
import { currencyWord, moneyNamed } from '@/lib/money-named';

const PROTECT = new Set(['exit', 'urgent']);

/** A line of words, one sentence to a line on the screen. */
function sentences(text: string): string[] {
  return text.split(/(?<=[.!?])\s+/).filter(Boolean);
}

/** Rows in sight before the rest of the opportunity flags fold under "N more". */
export const FLAGS_IN_SIGHT = 3;

/**
 * Which flags on the book the card lists, in order: every exit and urgent flag, then the opportunity
 * flags, then "Nothing flagged yet" (weights and loss lines not checked - never an all-clear). The idle
 * cash and behind-pace notes and the true all-clear are left out. `folded` are the opportunity rows past
 * the first three rows in all; exit and urgent rows never fold. A holding's size is left to the "Past your limit" card,
 * which holds it to the reader's own limit and never to Lyra's 20%. `direct` is the founder's own account
 * (`useDirectCalls`): its line on size says more than that card does, so it stays here.
 */
export function goalFlags(all: PortfolioAction[], direct = false): { shown: PortfolioAction[]; folded: PortfolioAction[] } {
  const actions = direct ? all : all.filter((action) => action.kind !== 'trim_concentration');
  const protect = actions.filter((action) => PROTECT.has(action.urgency));
  const chances = actions.filter((action) => action.urgency === 'opportunity');
  const unchecked = actions.filter((action) => action.id === 'splits-unchecked');
  const room = Math.max(0, FLAGS_IN_SIGHT - protect.length);
  return { shown: [...protect, ...chances.slice(0, room), ...unchecked], folded: chances.slice(room) };
}

function FlagRow({ flag }: { flag: PortfolioAction }) {
  const body = (
    <>
      <span className="block text-sub font-semibold text-ink">{flag.title}</span>
      <span className="block text-xs text-ink-2">{flag.detail}</span>
    </>
  );
  return (
    <li className="border-b border-line py-2 last:border-b-0">
      {flag.href ? (
        <Link prefetch={false} href={flag.href} className="block min-h-11 hover:underline">
          {body}
        </Link>
      ) : (
        body
      )}
    </li>
  );
}

function Flags({ actions }: { actions: PortfolioAction[] }) {
  const [open, setOpen] = useState(false);
  const { shown, folded } = goalFlags(actions, useDirectCalls());
  if (shown.length === 0 && folded.length === 0) return null;
  return (
    <div className="mt-2 border-t border-line pt-2">
      <p className={kitLabelClass}>Flagged on your book</p>
      <ul>
        {shown.map((flag) => (
          <FlagRow key={flag.id} flag={flag} />
        ))}
      </ul>
      {folded.length > 0 ? (
        <>
          <ul id="goal-more-flags" hidden={!open}>
            {folded.map((flag) => (
              <FlagRow key={flag.id} flag={flag} />
            ))}
          </ul>
          <button
            type="button"
            aria-expanded={open}
            aria-controls="goal-more-flags"
            onClick={() => setOpen((was) => !was)}
            className="inline-flex min-h-11 items-center text-sub font-medium text-blue-info hover:underline"
          >
            {open ? 'Show fewer' : `${folded.length} more`}
          </button>
        </>
      ) : null}
    </div>
  );
}

/** This card's name in Home's layout (`HOME_WIDGETS`). */
const GOAL_CARD = 'goal-cockpit';

/**
 * After a save, when this card is only here because a link asked for it: one press adds it to the reader's own Home.
 * It never adds itself, and it says nothing to a reader who already has the card.
 */
function ShowOnHome() {
  const cards = useHomeCards();
  const [pressed, setPressed] = useState(false);
  const said = useRef<HTMLParagraphElement>(null);
  const on = cards?.isOn(GOAL_CARD) ?? true;
  // The button goes when it is pressed, so the focus moves to the words that replace it.
  useEffect(() => {
    if (pressed && on) said.current?.focus();
  }, [pressed, on]);
  if (!cards || (on && !pressed)) return null;
  return on ? (
    <p ref={said} tabIndex={-1} role="status" className="text-sub text-ink-2 outline-none">On your Home</p>
  ) : (
    <Action
      quiet
      wide
      onClick={() => {
        setPressed(true);
        cards.show(GOAL_CARD);
      }}
    >
      Show it on Home
    </Action>
  );
}

function GoalEditor({ currentTarget, startOpen }: { currentTarget: number | null; startOpen: boolean }) {
  const { open, setOpen, value, edit, saving, saved, error, submit } = useGoalTarget(currentTarget, startOpen);
  // On Home, the setup row or Connect Telegram may already hold the page's one gradient button. With
  // neither, this Save holds it while the editor is open.
  const taken = useGradientTaken();
  if (!open) {
    return (
      <div className={saved ? 'grid gap-[12px] pt-[4px]' : undefined}>
        {saved ? <ShowOnHome /> : null}
        <RowActions>
          <TextAction label={currentTarget ? 'Change goal' : 'Set a goal'} onClick={() => setOpen(true)} />
        </RowActions>
      </div>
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
        <Action type="submit" quiet={taken} className={taken ? 'font-semibold' : ''} disabled={saving}>
          {saving ? 'Saving' : 'Save'}
        </Action>
        {currentTarget ? <TextAction label="Clear goal" onClick={() => void submit(true)} disabled={saving} /> : null}
        <TextAction label="Cancel" onClick={() => setOpen(false)} disabled={saving} />
      </RowActions>
    </form>
  );
}

/** With a plan the goal is changed on its own page, which asks for its date and amounts too. */
function PlanLinks({ plan, currentTarget }: { plan: GoalCardPlan; currentTarget: number | null }) {
  const taken = useGradientTaken();
  if (plan.state === 'none' && !currentTarget) return <NoGoalYet quiet={taken} />;
  return (
    <div className="grid gap-[12px] pt-[4px]">
      <ShowOnHome />
      <RowActions>
        <TextAction label={plan.state === 'none' || plan.noDate ? 'Add a date to see the road to it' : 'Change goal'} href="/goal/set" />
        {/* One tap to the whole loop: the goal, today's idea, pretend money, and whether it paid. */}
        {plan.state === 'saved' ? <TextAction label="Test an idea" href="/test-an-idea" /> : null}
      </RowActions>
    </div>
  );
}

/**
 * "Your goal and cash" on Home, as home-widgets-money.html draws it: how far the book is towards the
 * reader's own goal, the book and the cash free, and a blue bar (progress is neither up nor down).
 * The goal is set and changed in the card itself, so the card has no arrow; "/?goal=1" opens it with
 * the editor open. Signed out, the line is "Sign in to set a goal" and the row opens sign in. A broken
 * setup or a holding past its loss line stays listed under it.
 *
 * With `plan` (a reader signed in to an account that can keep one) the goal opens its own page, and one with a date
 * has a second half, "To 2034": the road to it, as chart-goal-fan-v3.html draws it.
 */
export function SimpleGoal({
  goal,
  actions,
  currency,
  bookValue,
  cash,
  totalsNote = null,
  accountCurrency = null,
  goalCurrency = null,
  currentTarget = null,
  canSetTarget = false,
  noTarget,
  isEmptyState = false,
  uncounted = false,
  noHoldings = false,
  editing = false,
  sample = false,
  plan,
  goalUnread = false,
  cashUnread = false,
  next,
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
  /** The currency a saved goal is in: the account's, or the one it had when the goal was set. A book shown in another draws no progress toward it. */
  goalCurrency?: string | null;
  currentTarget?: number | null;
  canSetTarget?: boolean;
  /** Why no goal can be set here: signed out it needs an account; Solo keeps none. */
  noTarget?: 'signed-out' | 'solo';
  /** Nothing saved yet: no holdings and no cash. */
  isEmptyState?: boolean;
  /** No holdings saved: there is no return to speak of. */
  noHoldings?: boolean;
  /** Holdings, but none in the total (`noneCounted`): no share of the goal, book total or gain is drawn from it. */
  uncounted?: boolean;
  /** Asked for by "/?goal=1": the editor starts open. */
  editing?: boolean;
  sample?: boolean;
  plan?: GoalCardPlan;
  /** The goal could not be read: said as that, never as no goal, and no goal can be set over it from here. */
  goalUnread?: boolean;
  /** The cash or its currency could not be read: with no holdings, never said as nothing saved. */
  cashUnread?: boolean;
  /** The card's last part: one idea to try, when Home has one for this reader. */
  next?: React.ReactNode;
}) {
  const [half, setHalf] = useState<'so-far' | 'ahead'>('so-far');
  const kept = plan?.state === 'saved' ? plan : null;
  const road = kept?.road ?? null;
  // The question as first drawn. It stays while the page is open, even if the page is read again once it has been shown.
  const [monthly] = useState(() => (kept?.monthly?.ask ? kept.monthly : null));
  // The colour as first drawn. An answer reads the page again, and a colour must not appear or go while the card is on screen.
  const [colour] = useState(() => kept?.colour ?? null);
  const ahead = road !== null && half === 'ahead';
  const otherCurrency = accountCurrency !== null && accountCurrency !== currency;
  const money = (value: number) => (otherCurrency ? moneyNamed(value, currency) : formatWholeCurrency(value, currency));
  // No goal of the reader's own in play: the milestone ladder is Lyra's rung, so no progress is drawn.
  // A saved goal can still be behind that: no currency set, kept in another currency than the book, or reached.
  const noGoal = goal.targetIsMilestone;
  const savedGoal = noGoal && currentTarget !== null && currentTarget > 0;
  const goalNoCurrency = savedGoal && goalCurrency === null;
  const goalElsewhere = savedGoal && goalCurrency !== null && goalCurrency !== currency;
  const goalReached = savedGoal && goalCurrency === currency && currentTarget !== null && goal.equity >= currentTarget;
  const signedOut = !canSetTarget && noTarget === 'signed-out';
  const sub = signedOut
    ? 'Sign in to set a goal'
    : goalNoCurrency
    ? 'Goal saved'
    : goalElsewhere
      ? `Goal set in ${currencyWord(goalCurrency)}`
      : goalReached
        ? `Goal of ${money(currentTarget)} reached`
        : noGoal
          ? kept ? (kept.rate ? `Towards ${kept.rate}` : 'Goal saved') : goalUnread ? 'Not read just now' : 'No goal set'
          : `Towards ${money(goal.target)}`;
  const bookLine = uncounted ? (cash > 0 ? `${money(cash)} cash free` : null) : cash > 0 ? `${money(bookValue)} in your book · ${money(cash)} cash free` : `${money(bookValue)} in your book`;

  // The goal is set in the card, so there is no page to open; signed out, the row opens sign in.
  const header = { title: 'Your goal and cash', icon: Flag, sub, ...(signedOut ? { href: '/auth/login', linkLabel: 'Sign in to set a goal' } : kept ? { href: '/goal', linkLabel: 'Open your goal' } : {}) };
  // Signed out with nothing saved, the header says all there is to say.
  if (signedOut && isEmptyState) return <div id="goal" data-holds-place className="scroll-mt-20"><SimpleSection {...header} /></div>;

  return (
    // id="goal": where the goal-pace action and the /goal reply on Telegram send a reader ("/?goal=1#goal").
    <div id="goal" data-holds-place className="scroll-mt-20">
      <SimpleSection {...header} label={sample ? <DataMark kind="sample" /> : undefined}>
        {road ? (
          <div className="py-1">
            <Segmented label="Your goal" value={half} onChange={setHalf} options={[{ value: 'so-far', label: 'So far' }, { value: 'ahead', label: `To ${road.year}` }]} />
          </div>
        ) : null}
        {ahead ? (
          <>
            <div className="-mx-[16px]"><HomeRoad amountNow={road.amountNow} currency={road.currency} /></div>
            {road.note ? <p data-road-note className="pb-[12px] text-small text-ink-3">{road.note}</p> : null}
          </>
        ) : null}
        <div className={ahead ? 'hidden' : 'grid gap-2 py-1'}>
          {!noGoal && !isEmptyState && !uncounted ? (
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
            <p className="text-sub text-ink-2">{cashUnread ? 'Your cash could not be read just now.' : goalUnread ? 'No holdings or cash saved yet.' : 'Nothing saved yet.'}</p>
          ) : bookLine ? (
            <p className="text-sub text-ink-2">{bookLine}</p>
          ) : null}
          {goalNoCurrency && !cashUnread ? <p className="text-xs text-ink-2">Progress shows once your currency is set.</p> : null}
          {goalElsewhere ? (
            <div data-goal-elsewhere className="text-xs text-ink-2">
              <p>Your goal is in {currencyWord(goalCurrency)}{accountCurrency === null || goalCurrency === accountCurrency ? <>, your account&apos;s currency</> : null}.</p>
              <p>Your book is shown in {currencyWord(currency)}, so no progress is drawn.</p>
            </div>
          ) : null}
          {!isEmptyState && !noHoldings && !uncounted ? <p className="text-xs text-ink-2">{goal.returnLine}</p> : null}
          {kept?.path && !isEmptyState ? <PathBar path={kept.path} words={kept.standing.join(' ')} money={money} /> : (!noGoal || kept?.standing.length) && !isEmptyState
            ? (kept?.standing.length ? kept.standing : uncounted ? [] : sentences(goal.paceLine)).map((line) => (
                <p key={line} className="text-xs text-ink-2">
                  {line}
                </p>
              ))
            : null}
          {totalsNote ? <p className="text-xs text-ink-2">{totalsNote}</p> : null}
          {otherCurrency ? (
            <div data-currency-note className="text-xs text-ink-2">
              <p>Shown in {currencyWord(currency)}, the currency of these holdings.</p>
              <p>Your account currency is {currencyWord(accountCurrency)}; this total is not converted.</p>
            </div>
          ) : null}
          {colour && !isEmptyState ? <GoalColourNote note={colour} /> : null}
          {monthly && !isEmptyState ? <MonthlyQuestion monthly={monthly} /> : null}
          {goalUnread ? (
            <div className="grid gap-[12px] pt-[4px]">
              <Notice kind="trouble" headline="Your goal could not be read just now." lines={['Nothing you saved has changed.']} />
              <TryAgain />
            </div>
          ) : canSetTarget ? plan ? <PlanLinks plan={plan} currentTarget={currentTarget} /> : <GoalEditor currentTarget={currentTarget} startOpen={editing} /> : null}
          {!canSetTarget && noTarget === 'solo' ? <p data-no-target className="text-xs text-ink-2">Solo keeps no goal.</p> : null}
          {isEmptyState && !cashUnread ? (
            // Under "Set a goal": the two 44px taps reach 8px past each link, so 16px and more keeps them apart.
            <div className="mt-[10px]">
              <RowActions>
                <TextAction label="Add holdings and cash" href="/onboarding?replay=1" />
              </RowActions>
            </div>
          ) : null}
        </div>
        <Flags actions={actions} />
        {next}
      </SimpleSection>
    </div>
  );
}
