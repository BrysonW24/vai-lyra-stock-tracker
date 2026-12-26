'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import { GoalQuestion } from './GoalQuestion';
import { JoinLast, type Finish } from './JoinLast';
import { JoinLayout } from './JoinLayout';
import { JoinOwn } from './JoinOwn';
import { Sentences } from '@/components/Sentences';
import type { OnboardingState } from '@/lib/onboarding';
import { GOAL_AT, LAST_AT, OWN_AT } from '@/lib/onboarding-beat';

/**
 * Setup's own screens, as join-in-five-v3.html draws them: what you own, your goal, your own line. An account has made
 * itself in the two before them, so its bar goes on from there. With no account there are two and the bar says so: a
 * goal is kept in an account.
 */
export function JoinSteps({ state, update, held: book, saved, account, busy, error, notice, saveHoldings, fileSaved, finish }: {
  state: OnboardingState;
  update: (state: OnboardingState) => void;
  /** What the book already holds; null until it is read. */
  held: ReadonlySet<string> | null;
  /** True for a share already in the book, from before or from this visit. */
  saved: (symbol: string) => boolean;
  /** The answers go to an account. Otherwise they stay on this device: Look around, and Solo. */
  account: boolean;
  busy: boolean;
  error?: ReactNode;
  notice?: ReactNode;
  /** Saves these to the book. False when something was not saved, which `error` then says. */
  saveHoldings: (portfolio: OnboardingState['portfolio']) => Promise<boolean>;
  /** A broker file's shares are in the book. */
  fileSaved: (symbols: string[]) => void;
  finish: Finish;
}) {
  const at = state.firstQuestion ?? OWN_AT;
  const of = account ? 5 : 2;
  const page = useRef<HTMLElement>(null);
  const first = useRef(true);
  // The next screen is read from its name. The first one is left alone: nothing was pressed to reach it.
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const name = page.current?.querySelector('h1');
    name?.setAttribute('tabindex', '-1');
    name?.focus({ preventScroll: true });
    window.scrollTo?.(0, 0);
  }, [at]);

  /** What you own is settled: on to the goal, or to the last screen where no account would keep one. */
  const settled = (portfolio: OnboardingState['portfolio']) => {
    const owns = portfolio.length > 0;
    update({
      ...state,
      portfolio,
      firstAmounts: undefined,
      typedHere: undefined,
      completedSteps: owns ? [...new Set([...state.completedSteps, 5])] : state.completedSteps.filter((step) => step !== 5),
      skipped: owns ? (state.skipped ?? []).filter((beat) => beat !== 'holdings') : [...new Set([...(state.skipped ?? []), 'holdings' as const])],
      firstQuestion: account ? GOAL_AT : LAST_AT,
    });
  };
  const go = (to: number) => update({ ...state, firstQuestion: to });
  // On the last screen, what was saved on this visit is in the book too.
  const added = state.portfolio.map(({ symbol }) => symbol).filter(saved);
  const held = at !== LAST_AT || (!book && added.length < state.portfolio.length) ? book : new Set([...(book ?? []), ...added]);

  return (
    <main ref={page} className="min-h-[100dvh] bg-[var(--lyra-ground)] text-ink">
      <fieldset disabled={busy} className="min-w-0">
        <div data-setup-column className="mx-auto w-full max-w-[430px] px-4 pb-[max(24px,env(safe-area-inset-bottom))] pt-[max(10px,env(safe-area-inset-top))] lg:max-w-[1040px]">
          {at === LAST_AT ? (
            <JoinLast state={state} held={held} account={account} of={of} notice={notice} error={error} onBack={() => go(OWN_AT)} finish={finish} />
          ) : at === GOAL_AT ? (
            <JoinLayout
              step={4} of={of} title="Your goal" sub={<Sentences plain headline="Optional." lines={['Change it any time']} />}
              onSkip={() => go(LAST_AT)} onBack={() => go(OWN_AT)} notice={notice} error={error}
              picture={<GoalQuestion onNext={() => go(LAST_AT)} />}
            />
          ) : (
            <JoinOwn
              state={state} update={update} held={held} saved={saved} account={account} step={account ? 3 : 1} of={of}
              notice={notice} error={error} saveHoldings={saveHoldings} fileSaved={fileSaved} settled={settled}
            />
          )}
        </div>
      </fieldset>
    </main>
  );
}
