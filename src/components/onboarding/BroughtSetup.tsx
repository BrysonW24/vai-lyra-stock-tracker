'use client';

import type { ReactNode } from 'react';
import { Action, ListCard, PlainRow } from '@/components/ScreenKit';
import { PageHeader, StepHeader } from '@/components/ScreenKitForms';
import { marketsHeld } from '@/lib/demo-carryover';
import type { OnboardingState } from '@/lib/onboarding';
import type { Beat } from '@/lib/onboarding-beat';

/** Setup's seven questions, in the order it asks them, by the names the drawing gives them. */
const NAMES: [Beat, string][] = [
  ['profile', 'About you'],
  ['markets', 'Your markets'],
  ['watchlist', 'Names you watch'],
  ['holdings', 'Your holdings'],
  ['strategy', 'Your strategy'],
  ['capital', 'Your money'],
  ['alerts', 'Your alerts'],
];
const HAVE_IT = { label: 'Have it', kind: 'good' } as const;

/**
 * look-around-v3.html, frame 8: a new account opened after a look around. Setup shows what it already has from
 * this device and asks only the rest. "Skip for now" keeps what it has and leaves the rest waiting on Home.
 */
export function BroughtSetup({ state, busy, error, onAnswer, onSkip }: {
  state: OnboardingState;
  busy: boolean;
  error?: ReactNode;
  onAnswer: () => void;
  onSkip: () => void;
}) {
  const have = new Set<Beat>(state.have ?? []);
  const left = NAMES.filter(([beat]) => !have.has(beat));
  const holdings = state.portfolio.length;
  const names = state.watchlist.length;
  const questions = left.length === 1 ? '1 question' : `${left.length} questions`;
  return (
    <main className="min-h-[100dvh] bg-[var(--lyra-ground)] text-ink">
      <fieldset disabled={busy} className="min-w-0">
        <div className="mx-auto flex min-h-[100dvh] w-full max-w-[375px] flex-col gap-[12px] px-4 pb-[max(24px,env(safe-area-inset-bottom))] pt-[max(10px,env(safe-area-inset-top))]">
          <PageHeader title="Set up Lyra" sub={left.length === 1 ? '1 short question left' : `${left.length} short questions left`} />
          <StepHeader step={have.size} of={NAMES.length} />
          {error}
          <ListCard title="From your look around">
            {have.has('holdings') && <PlainRow tall name="Your holdings" second={`${holdings}, brought from this device`} tag={HAVE_IT} />}
            {have.has('watchlist') && <PlainRow tall name="Names you watch" second={`${names}, brought from this device`} tag={HAVE_IT} />}
            {have.has('markets') && <PlainRow tall name="Your markets" second={`${marketsHeld(state.portfolio.map((held) => held.symbol))}, from what you hold`} tag={HAVE_IT} />}
          </ListCard>
          <ListCard title="Still to ask">
            {left.map(([beat, name], i) => <PlainRow key={beat} number={i + 1} name={name} />)}
          </ListCard>
          <div className="grid gap-[8px]">
            <Action wide onClick={onAnswer}>Answer {questions}</Action>
            <Action wide quiet onClick={onSkip}>Skip for now</Action>
          </div>
        </div>
      </fieldset>
    </main>
  );
}
