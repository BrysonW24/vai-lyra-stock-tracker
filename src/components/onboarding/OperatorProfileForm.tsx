'use client';

import type { OperatorProfile } from '@/lib/onboarding';
import { Check } from 'lucide-react';
import { useState } from 'react';
import { LyraIdle } from '@/components/onboarding/LyraIdle';
import { HOLD_QUESTION, HOLD_TIMES, HOLD_WORDS, holdTimeOf, withHoldTime } from '@/lib/hold-time';
import { thresholdsForRisk } from '@/lib/portfolio-actions';
import { HoldPicture } from './HoldPicture';
import { AnswerRow } from './SetupAnswerFrame';

interface OperatorProfileFormProps {
  profile: OperatorProfile;
  onChange: (profile: OperatorProfile) => void;
  onNext: () => void;
  /** What the button says once everything is answered. */
  nextLabel?: string;
  /** This question was opened from an already completed setup. */
  revisiting?: boolean;
  /**
   * Ask "How long do you hold?" once, with pictures, in place of the style and time frame questions. Every screen that
   * shows this form passes it.
   */
  holdPictures?: boolean;
  /** The style and time frame saved now, said beside that question when they may not be the reader's own. Never picked. */
  savedNow?: Pick<OperatorProfile, 'investingStyle' | 'preferredTimeframe'>;
}

type QKey =
  | 'tradedBefore'
  | 'experienceLevel'
  | 'investingStyle'
  | 'primaryGoal'
  | 'preferredTimeframe'
  | 'riskComfort'
  | 'beginnerMotivation'
  | 'beginnerKnowledge'
  | 'beginnerInvolvement'
  | 'beginnerLearningStyle'
  | 'beginnerHorizon';

interface Question {
  key: QKey;
  prompt: string;
  options: { value: string; label: string }[];
}

// The single gate question shown first. Everything else branches off its answer.
const GATE_QUESTION: Question = {
  key: 'tradedBefore',
  prompt: 'Have you traded stocks before?',
  options: [
    { value: 'yes', label: 'Yes, I have traded before' },
    { value: 'no', label: "No, I'm new to this" },
  ],
};

// Shown when the user HAS traded - the original operator questions.
export const EXPERIENCED_QUESTIONS: Question[] = [
  {
    key: 'experienceLevel',
    prompt: 'How experienced are you?',
    options: [
      { value: 'beginner', label: 'Beginner' },
      { value: 'intermediate', label: 'Intermediate' },
      { value: 'advanced', label: 'Advanced' },
      { value: 'professional', label: 'Professional / active trader' },
    ],
  },
  {
    key: 'investingStyle',
    prompt: 'What is your style?',
    options: [
      { value: 'long_term', label: 'Long-term investor' },
      { value: 'swing_trader', label: 'Swing trader' },
      { value: 'momentum_trader', label: 'Momentum trader' },
      { value: 'mixed', label: 'Mixed' },
      { value: 'learning', label: 'Still learning' },
    ],
  },
  {
    key: 'primaryGoal',
    prompt: 'What matters most right now?',
    options: [
      { value: 'grow_portfolio', label: 'Grow my portfolio' },
      { value: 'find_better_entries', label: 'Find better entries' },
      { value: 'manage_risk', label: 'Manage risk' },
      { value: 'learn_technical', label: 'Learn technical analysis' },
      { value: 'track_ai_tech', label: 'Track AI & tech' },
      { value: 'build_discipline', label: 'Build discipline' },
    ],
  },
  {
    key: 'preferredTimeframe',
    prompt: 'Your preferred timeframe?',
    options: [
      { value: 'intraday', label: 'Intraday' },
      { value: 'daily', label: 'Daily' },
      { value: 'weekly', label: 'Weekly' },
      { value: 'monthly', label: 'Monthly' },
      { value: 'long_term', label: 'Long-term' },
    ],
  },
  {
    key: 'riskComfort',
    prompt: 'How much risk are you comfortable reviewing?',
    options: [
      { value: 'conservative', label: 'Conservative' },
      { value: 'balanced', label: 'Balanced' },
      { value: 'aggressive', label: 'Aggressive' },
      { value: 'experimental', label: 'Experimental' },
    ],
  },
];

// Shown when the user is NEW - plain-English questions that gather genuine insight
// about who they are and how to help them, with zero trading jargon.
const BEGINNER_QUESTIONS: Question[] = [
  {
    key: 'beginnerMotivation',
    prompt: "What's drawing you to investing?",
    options: [
      { value: 'grow_savings', label: 'Grow my savings over time' },
      { value: 'extra_income', label: 'Build extra income' },
      { value: 'learn_investing', label: 'Learn how investing works' },
      { value: 'long_term_wealth', label: 'Build long-term wealth' },
    ],
  },
  {
    key: 'beginnerKnowledge',
    prompt: 'How much do you know about the stock market?',
    options: [
      { value: 'scratch', label: 'Starting from scratch' },
      { value: 'some_basics', label: 'I know the basics' },
      { value: 'read_charts', label: "I've looked at charts before" },
    ],
  },
  {
    key: 'beginnerInvolvement',
    prompt: 'How hands-on do you want to be?',
    options: [
      { value: 'guide_me', label: 'Guide me - keep it simple' },
      { value: 'now_and_then', label: 'Check in now and then' },
      { value: 'weekly', label: 'Review it weekly' },
      { value: 'daily', label: 'Daily - I want to learn fast' },
    ],
  },
  {
    key: 'beginnerLearningStyle',
    prompt: 'How do you like to learn?',
    options: [
      { value: 'plain_english', label: 'Explain things in plain English' },
      { value: 'real_examples', label: 'Show me real examples' },
      { value: 'step_by_step', label: 'Step-by-step guidance' },
      { value: 'just_signal', label: 'Just tell me the signal' },
    ],
  },
  {
    key: 'beginnerHorizon',
    prompt: 'When do you hope to see results?',
    options: [
      { value: 'few_months', label: 'In the next few months' },
      { value: 'year_or_two', label: 'A year or two' },
      { value: 'many_years', label: "Many years - I'm patient" },
      { value: 'unsure', label: 'Not sure yet' },
    ],
  },
  // The first run asks everyone this (onboarding.html, screen 5), so the form does too.
  EXPERIENCED_QUESTIONS.find((question) => question.key === 'riskComfort')!,
];

/** "an 8%", "an 18%", "a 6%": the article follows how the number is said. */
export const articleFor = (n: number) => (/^(8|11|18)/.test(String(n)) ? 'an' : 'a');

/**
 * What the risk answer changes, read from the same thresholds the portfolio cards use so the two
 * cannot drift (audit V4-019).
 */
export function riskLine(risk: string | undefined): string {
  if (!risk) return 'This sets how far a holding can fall or rise before Lyra flags it for review.';
  const { cutLossPct, takeProfitPct } = thresholdsForRisk(risk);
  const name = risk.charAt(0).toUpperCase() + risk.slice(1);
  const a = articleFor;
  const fall = Math.abs(cutLossPct);
  return `${name}: Lyra flags a holding for review at ${a(fall)} ${fall}% fall or ${a(takeProfitPct)} ${takeProfitPct}% gain.`;
}

export function OperatorProfileForm({ profile, onChange, onNext, nextLabel = 'Continue', revisiting = false, holdPictures = false, savedNow }: OperatorProfileFormProps) {
  // Only reveal the branch once the gate question is answered.
  const branchQuestions =
    profile.tradedBefore === 'yes' ? EXPERIENCED_QUESTIONS : profile.tradedBefore === 'no' ? BEGINNER_QUESTIONS : [];
  const activeQuestions: Question[] = [GATE_QUESTION, ...branchQuestions].filter((q) => !(holdPictures && q.key === 'preferredTimeframe'));
  const hold = holdTimeOf(profile);
  const styleWords = (from: NonNullable<OperatorProfileFormProps['savedNow']>) => EXPERIENCED_QUESTIONS.flatMap(({ key, options }) =>
    key === 'investingStyle' || key === 'preferredTimeframe' ? options.find(({ value }) => value === from[key])?.label ?? [] : []);
  const saidBefore = hold || savedNow ? [] : styleWords(profile);

  // Someone new who answered before risk was asked here is asked it now, and can still save without it.
  const [savedWithoutRisk] = useState(
    () => profile.tradedBefore === 'no' && !profile.riskComfort && BEGINNER_QUESTIONS.every((q) => q.key === 'riskComfort' || Boolean(profile[q.key])),
  );
  const left = activeQuestions.filter((q) => !profile[q.key] && !(q.key === 'riskComfort' && savedWithoutRisk && profile.tradedBefore === 'no')).length;
  const allAnswered = Boolean(profile.tradedBefore) && left === 0;

  const beginnerMode = profile.tradedBefore === 'no';
  const subtitle = beginnerMode
    ? 'No jargon - these just tailor Lyra to how you like to learn.'
    : 'So Lyra can match its reads to your style.';

  // An older setup kept only three answers (row 300): say why style, goal and timeframe are asked again.
  const olderSetup =
    revisiting &&
    profile.tradedBefore === 'yes' &&
    Boolean(profile.experienceLevel) &&
    (!profile.investingStyle || !profile.primaryGoal || (!holdPictures && !profile.preferredTimeframe));

  const selectOption = (qKey: QKey, value: string) => {
    onChange({ ...profile, [qKey]: value } as OperatorProfile);
  };

  // Flat, no-scroll layout: every question stays on screen as a tight label + a
  // wrap of compact option pills, so the whole step is visible at a glance and
  // nothing collapses, expands, or auto-scrolls out from under the user.
  return (
    <div data-setup-form className="space-y-3">
      {/* No "0/1" counter here (audit V4-018): the button below says how many answers are left. */}
      <p className="text-sm leading-snug text-ink-2">{subtitle}</p>
      {olderSetup && (
        <p className="text-xs leading-snug text-ink-3">
          Your earlier setup kept only some answers, so please pick {holdPictures ? 'how long you hold and your goal' : 'your style, goal and time frame'} again.
        </p>
      )}

      <div className="space-y-2">
        {activeQuestions.map((q) => {
          if (holdPictures && q.key === 'investingStyle') {
            return (
              <div key={q.key}>
                <p className="mb-1 text-xs font-semibold uppercase tracking-[0.12em] text-ink-3">{HOLD_QUESTION}</p>
                {/* An older answer that is none of these: it is said, and it stays until one is tapped. */}
                {saidBefore.length > 0 && <p className="mb-1.5 text-xs leading-snug text-ink-2">Your saved answer: {saidBefore.join(', ')}.</p>}
                {savedNow && <p className="mb-1.5 text-xs leading-snug text-ink-2">Saved now, until you save a new answer: {styleWords(savedNow).join(', ')}.</p>}
                <ul className="terminal-panel overflow-hidden rounded-card">
                  {HOLD_TIMES.map((time) => (
                    <AnswerRow key={time} name={HOLD_WORDS[time].label} second={HOLD_WORDS[time].line} picture={<HoldPicture hold={time} />}
                      picked={hold === time} onClick={() => onChange(withHoldTime(profile, time))} />
                  ))}
                </ul>
              </div>
            );
          }
          const value = profile[q.key] as string | undefined;
          return (
            <div key={q.key}>
              <p className="mb-1 text-xs font-semibold uppercase tracking-[0.12em] text-ink-3">{q.prompt}</p>
              <div className="flex flex-wrap gap-1.5">
                {q.options.map((o) => {
                  const selected = value === o.value;
                  return (
                    <button
                      key={o.value}
                      type="button"
                      onClick={() => selectOption(q.key, o.value)}
                      aria-pressed={selected}
                      // One chosen look for every question: a solid fill, white text and a tick
                      // (audit V4-088). It was a different pale colour on a pale tint per question.
                      className={`inline-flex items-center gap-1.5 rounded-cell border px-2.5 py-1 text-[12px] leading-tight transition min-h-7 max-lg:min-h-11 [@media(pointer:coarse)]:min-h-11 ${
                        selected
                          ? 'border-blue-deep bg-blue-deep font-semibold text-white'
                          : 'border-line-strong bg-panel text-ink-2 hover:border-line-hair hover:text-ink'
                      }`}
                    >
                      {selected && <Check size={14} strokeWidth={3} aria-hidden="true" className="shrink-0" />}
                      {o.label}
                    </button>
                  );
                })}
              </div>
              {q.key === 'riskComfort' && <p className="mt-1.5 text-xs leading-snug text-ink-2">{riskLine(value)}</p>}
            </div>
          );
        })}
      </div>

      {/* Before the gate is answered the step is sparse - let the Lyra mark idle in
          the empty space above the action. It unmounts the moment a branch fills the screen. */}
      {!profile.tradedBefore && (
        <div className="flex justify-center pt-10">
          <LyraIdle caption="pick one to begin" />
        </div>
      )}

      <button
        data-setup-primary
        onClick={onNext}
        disabled={!allAnswered}
        className={`min-h-[44px] w-full rounded-cell border px-4 py-2.5 text-sm font-semibold transition ${
          allAnswered
            ? // The same solid Continue every other setup step ends on (audit V4-089).
              'border-transparent bg-[image:var(--lyra-cta-gradient)] text-white shadow-[0_10px_24px_-10px_rgba(67,209,139,0.55)] hover:brightness-110'
            : 'cursor-not-allowed border-line bg-panel text-ink-dim'
        }`}
      >
        {allAnswered
          ? nextLabel
          : !profile.tradedBefore
            ? 'Choose an answer to continue'
            : `Answer ${left} more to continue`}
      </button>
    </div>
  );
}
