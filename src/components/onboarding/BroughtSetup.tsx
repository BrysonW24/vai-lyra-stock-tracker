'use client';

import type { ReactNode } from 'react';
import { Action, ListCard, PlainRow } from '@/components/ScreenKit';
import { PageHeader, StepHeader } from '@/components/ScreenKitForms';
import { marketsHeld } from '@/lib/demo-carryover';
import type { OnboardingState, OperatorProfile } from '@/lib/onboarding';
import { firstRunQuestions, firstRunUnsure, type Beat } from '@/lib/onboarding-beat';
import { HOLD_WORDS, holdTimeOf } from '@/lib/hold-time';
import { EXPERIENCED_QUESTIONS } from './OperatorProfileForm';

/** Setup's questions, in the order it asks them, by the names the drawing gives them. */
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
const STARTED = { label: 'Started', kind: 'info' } as const;
const STEPS: Partial<Record<number, Beat>> = { 2: 'profile', 3: 'markets', 4: 'watchlist', 5: 'holdings' };

/** The questions this run has whole answers to: brought from the device, or answered before the account was made. */
export const answeredBeats = (state: OnboardingState): Beat[] =>
  Array.from(new Set([...(state.have ?? []), ...state.completedSteps.flatMap((step) => STEPS[step] ?? [])]));

const questions = (n: number) => (n === 1 ? '1 question' : `${n} questions`);
const sizes = (picked: number) => (picked === 0 ? 'Every company size' : picked === 1 ? '1 company size' : `${picked} company sizes`);

/** The answers given about the reader, in the words they were picked by. */
function aboutYou(profile: OperatorProfile = {}): string[] {
  const hold = holdTimeOf(profile);
  return EXPERIENCED_QUESTIONS.flatMap(({ key, options }, i) => {
    if (i === 0 && profile.tradedBefore === 'no') return 'New to this';
    if (hold && key === 'investingStyle') return HOLD_WORDS[hold].label;
    if (hold && hold !== 'unsure' && key === 'preferredTimeframe') return [];
    return options.find(({ value }) => value === profile[key])?.label ?? [];
  });
}

/**
 * look-around-v3.html, frame 8: a new account opened after a look around. Setup shows what it already has from
 * this device, in the reader's own answers, and asks only the rest. "Skip for now" keeps what it has and leaves the rest waiting on Home.
 *
 * Its number is how many questions the next screens ask, from where the reader left off. The drawing counted parts
 * ("Answer 4 questions") and the first question then read "1 of 6" (Lyra-comms, 24 Dec). A part this run does not
 * ask says so. Only an account sees this screen, so alerts are always asked.
 */
export function BroughtSetup({ state, busy, error, onAnswer, onSkip }: {
  state: OnboardingState;
  busy: boolean;
  error?: ReactNode;
  onAnswer: () => void;
  onSkip: () => void;
}) {
  const about = aboutYou(state.profile);
  const from = state.firstQuestion ?? 0;
  const brought = new Set<Beat>(state.have ?? []);
  const newHere = state.profile?.tradedBefore === 'no';
  const now = firstRunQuestions({ have: brought, newHere }).filter(({ at }) => at >= from);
  const upTo = firstRunUnsure(from, brought);
  const asks = (beat: Beat) => now.filter((question) => question.beat === beat).length;
  // Back leaves a part marked answered and asks it again, so a part still to be asked is never one Lyra has.
  const have = new Set<Beat>(answeredBeats(state).filter((beat) => asks(beat) === 0));
  // FirstAnswers does not ask someone who has never traded what they own.
  const asked = NAMES.filter(([beat]) => beat !== 'holdings' || have.has(beat) || !newHere);
  const left = asked.filter(([beat]) => !have.has(beat));
  // The bar counts steps and the button counts questions. Each says which (Lyra-comms, 25 Dec).
  const step = Math.max(1, have.size);
  const nowParts = left.filter(([beat]) => asks(beat) > 0);
  const later = left.filter(([beat]) => asks(beat) === 0);
  const holdings = state.portfolio.length;
  const names = state.watchlist.length;
  return (
    <main className="min-h-[100dvh] bg-[var(--lyra-ground)] text-ink">
      <fieldset disabled={busy} className="min-w-0">
        <div className="mx-auto flex min-h-[100dvh] w-full max-w-[375px] flex-col gap-[12px] px-4 pb-[max(24px,env(safe-area-inset-bottom))] pt-[max(10px,env(safe-area-inset-top))]">
          <PageHeader title="Set up Lyra" sub={`${upTo ? 'Up to ' : ''}${now.length} short ${now.length === 1 ? 'question' : 'questions'} now`} />
          <StepHeader step={step} of={asked.length} says={`Step ${step} of ${asked.length}`} />
          {error}
          <ListCard title="From your look around">
            {about.length > 0 && <PlainRow tall name="About you" second={about.join(', ')} tag={have.has('profile') ? HAVE_IT : STARTED} />}
            {have.has('holdings') && <PlainRow tall name="Your holdings" second={`${holdings}, brought from this device`} tag={HAVE_IT} />}
            {have.has('watchlist') && <PlainRow tall name="Names you watch" second={`${names}, brought from this device`} tag={HAVE_IT} />}
            {have.has('markets') && <PlainRow tall name="Your markets" second={state.have?.includes('markets') ? `${marketsHeld(state.portfolio.map((held) => held.symbol))}, from what you hold` : sizes(state.capTiers?.length ?? 0)} tag={HAVE_IT} />}
          </ListCard>
          <ListCard title="Still to ask">
            {nowParts.map(([beat, name], i) => (
              <PlainRow key={beat} tall number={i + 1} name={name} second={upTo && beat === 'holdings' ? '1 question, unless you are new to this' : questions(asks(beat))} />
            ))}
            {later.map(([beat, name]) => <PlainRow key={beat} tall name={name} second="Later, on Home" />)}
          </ListCard>
          <div className="grid gap-[8px]">
            <Action wide onClick={onAnswer}>Answer {upTo ? 'up to ' : ''}{questions(now.length)}</Action>
            <Action wide quiet onClick={onSkip}>Skip for now</Action>
          </div>
        </div>
      </fieldset>
    </main>
  );
}
