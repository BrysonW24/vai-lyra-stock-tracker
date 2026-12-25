'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import {
  Bell, BellOff, BookOpen, Check, Cpu, FlaskConical, Plus, Scale,
  Send, Shield, Sprout, Star, Target, TrendingUp, X, Zap, createLucideIcon, type IconNode, type LucideIcon,
} from 'lucide-react';
import { Action, IconTile, Notice, kitLabelClass } from '@/components/ScreenKit';
import { Sentences } from '@/components/Sentences';
import { StepHeader } from '@/components/ScreenKitForms';
import { OnboardingChannels } from '@/components/notifications/OnboardingChannels';
import { GoalQuestion } from './GoalQuestion';
import { SIZE_TICKS } from '@/lib/preferences/profile';
import { DEFAULT_WATCHLIST_ALERT_PCTS, type OnboardingState as Setup, type OperatorProfile } from '@/lib/onboarding';
import { firstRunQuestions, firstRunUnsure, HOLD_AT, OLD_TIMEFRAME_AT, type Beat } from '@/lib/onboarding-beat';
import { NO_SHARE_COUNT } from '@/lib/onboarding-save';
import { thresholdsForRisk } from '@/lib/portfolio-actions';
import { HOLD_QUESTION, HOLD_TIMES, HOLD_WORDS, holdTimeOf, withHoldTime, type HoldTime } from '@/lib/hold-time';
import { HoldPicture } from './HoldPicture';
import { EXPERIENCED_QUESTIONS, articleFor } from './OperatorProfileForm';
import { TickerLookupInput, type TickerLookup } from './TickerLookupInput';

/** One, two or three solid bars of three, as onboarding.html draws the experience levels. */
const levelBars = (solid: number) => createLucideIcon(`LevelBars${solid}`, ['M5 21v-6', 'M12 21V9', 'M19 21V3'].map((d, i): IconNode[number] => (
  ['path', { d, key: d, ...(i < solid ? {} : { opacity: '.3' }) }]
)));

// The icons onboarding.html gives each answer, in the order the questions list them. Style and time frame are one question now, with pictures.
const options: Record<number, LucideIcon[]> = {
  0: [levelBars(1), levelBars(2), levelBars(3), Star],
  2: [TrendingUp, Target, Shield, BookOpen, Cpu, Check],
  4: [Shield, Scale, Zap, FlaskConical],
};

const list = 'terminal-panel overflow-hidden rounded-panel divide-y divide-line';
// The kit's pick row (ChoiceList mark="pick"): 56px, 16px sides, a 36px tile and a 24px mark. The root
// is 15px, so the render's px sizes are written out.
const row = 'flex w-full min-h-[56px] items-center gap-[12px] px-[16px] py-[8px] text-left text-body font-semibold text-ink';
const mark = 'grid h-[24px] w-[24px] shrink-0 place-items-center border-[1.5px]';
const field = 'mt-[4px] block min-h-[48px] w-full rounded-cell border border-line-strong bg-panel px-3 text-base font-normal text-ink';
const fieldLabel = 'block text-sub font-semibold text-ink';
/**
 * `chosenSecond`: what an answer sets (the risk levels). Until an answer is chosen every answer shows
 * it, so a reader sees what each means before choosing; once one is chosen only that one keeps it, as
 * onboarding.html draws the chosen state (ruling, Lyra-comms 21 Dec).
 */
type Answer = { value: string; label: string; second?: string; chosenSecond?: string } & ({ icon: LucideIcon } | { picture: ReactNode });

/** The chosen risk answer's levels, as the render's Balanced row says them. */
function riskLevels(risk: string): string {
  const { cutLossPct, takeProfitPct } = thresholdsForRisk(risk);
  const fall = Math.abs(cutLossPct);
  return `Lyra flags a holding at ${articleFor(fall)} ${fall}% fall or ${articleFor(takeProfitPct)} ${takeProfitPct}% gain.`;
}

/** Arrows move focus within the list. Only a deliberate activation advances the question. */
function RadioAnswers({ choices, picked, answer }: { choices: Answer[]; picked?: string; answer: (value: string) => void }) {
  const [focus, setFocus] = useState(Math.max(0, choices.findIndex(c => c.value === picked)));
  return (
    <div role="radiogroup" aria-labelledby="first-heading" className={list}>
      {choices.map(({ label, value, second: always, chosenSecond, ...shown }, i) => {
        const second = always ?? (!picked || picked === value ? chosenSecond : undefined);
        return (
        <button key={value} type="button" role="radio" aria-checked={picked === value}
          className={`${row} ${picked === value ? 'bg-blue-tint' : 'hover:bg-well'}`}
          tabIndex={i === focus ? 0 : -1} onClick={() => answer(value)}
          onKeyDown={e => {
            const d = ['ArrowUp', 'ArrowLeft'].includes(e.key) ? -1 : ['ArrowRight', 'ArrowDown'].includes(e.key) ? 1 : 0;
            if (!d) return;
            e.preventDefault();
            const next = (i + choices.length + d) % choices.length;
            setFocus(next);
            e.currentTarget.parentElement?.querySelectorAll('button')[next]?.focus();
          }}>
          {'picture' in shown ? shown.picture : <IconTile row icon={shown.icon} />}
          <span className="min-w-0 flex-1">{label}
            {second && <span className="block text-xs font-normal text-ink-3">{second}</span>}
          </span>
          <span aria-hidden className={`${mark} rounded-full ${picked === value ? 'border-blue bg-blue text-white' : 'border-line-strong bg-panel'}`}>
            {picked === value && <Check size={14} strokeWidth={3} />}
          </span>
        </button>
        );
      })}
    </div>
  );
}

function Sizes({ state, update }: { state: Setup; update: (state: Setup) => void }) {
  const sizes = state.capTiers ?? [];
  return <div className={list}>
    {SIZE_TICKS.map(({ id, label, plain }, i) => {
      const chosen = sizes.includes(id);
      return (
        <button type="button" role="checkbox" aria-checked={chosen} key={id} className={`${row} ${chosen ? 'bg-blue-tint' : ''}`}
          onClick={() => update({ ...state, capTiers: chosen ? sizes.filter(item => item !== id) : [...sizes, id] })}>
          <span aria-hidden className="grid h-[36px] w-[36px] shrink-0 place-items-center rounded-cell bg-blue-tint text-blue-info">
            <span className="rounded-full border border-current" style={{ width: 5 + i * 3.5, height: 5 + i * 3.5 }} />
          </span>
          <span className="min-w-0 flex-1">{id === 'penny' ? 'Penny' : id === 'mega' ? 'Mega' : label}
            <span className="block text-xs font-normal text-ink-3">{plain.replace('worth ', '').replace(/^under/, 'Under').replace(/^over/, 'Over').replace(/^the/, 'The')}</span>
          </span>
          <span aria-hidden className={`${mark} rounded-[7px] ${chosen ? 'border-blue bg-blue text-white' : 'border-line-strong bg-panel'}`}>
            {chosen && <Check size={14} strokeWidth={3} />}
          </span>
        </button>
      );
    })}
  </div>;
}

const numeric = (raw: string) => /^(?:\d+\.?\d*|\.\d+)$/.test(raw) && Number.isFinite(+raw) && +raw > 0 ? Number(raw) : undefined;
type Draft = { quantity?: string; averageBuyPrice?: string };

function Names({ state, update, book, held }: { state: Setup; update: (state: Setup) => void; book: boolean; held: Set<string> | null }) {
  const names = book ? state.portfolio : state.watchlist;
  const [more, setMore] = useState(false);
  const add = (ticker: TickerLookup) => {
    const item = {
      symbol: ticker.symbol, name: ticker.name ?? undefined, lastPrice: ticker.price ?? undefined,
      currency: ticker.currency ?? undefined, priceAsOf: ticker.asOf ?? undefined,
    };
    if (book) update({ ...state, portfolio: [...state.portfolio, item] });
    else update({ ...state, watchlist: [...state.watchlist, { ...item, alertPcts: [...DEFAULT_WATCHLIST_ALERT_PCTS] }] });
    setMore(false);
  };
  const edit = (symbol: string, key: keyof Draft, raw: string) => {
    update({
      ...state,
      firstAmounts: { ...state.firstAmounts, [symbol]: { ...state.firstAmounts?.[symbol], [key]: raw } },
      portfolio: state.portfolio.map(h => h.symbol === symbol ? { ...h, [key]: numeric(raw) } : h),
    });
  };
  const remove = (symbol: string) => {
    const amounts = { ...state.firstAmounts };
    delete amounts[symbol];
    update(book
      ? { ...state, portfolio: state.portfolio.filter(h => h.symbol !== symbol), firstAmounts: amounts }
      : { ...state, watchlist: state.watchlist.filter(w => w.symbol !== symbol) });
  };
  // onboarding.html names the holding's box "Ticker" above it, like the two boxes under it. The box keeps
  // its own fuller spoken name, which holds the word.
  const tickerLabel = <span aria-hidden className={`${fieldLabel} mb-[4px]`}>Ticker</span>;
  return <>
    {(!book || !names.length || more) && (book
      ? <div>{tickerLabel}<TickerLookupInput placeholder="Ticker" onAdd={add} existing={names.map(n => n.symbol)} /></div>
      : <TickerLookupInput placeholder="Ticker or company" onAdd={add} existing={names.map(n => n.symbol)} />)}
    {!names.length && !book && <Notice headline="No names yet." lines={['Add one, or tap Skip.']} />}
    {names.length > 0 && <ul className={book ? 'space-y-3' : list}>
      {names.map(({ symbol, name, currency }, i) => {
        const holding = state.portfolio[i];
        const draft = state.firstAmounts?.[symbol];
        const box = (
          <div className={`flex items-center justify-between ${book ? 'min-h-[48px] gap-2 rounded-cell border border-line-strong bg-panel pl-3' : 'gap-[12px]'}`}>
            {!book && <span aria-hidden className="grid h-[36px] w-[36px] shrink-0 place-items-center rounded-cell bg-blue-tint text-sub font-bold text-blue-info">{symbol.slice(0, 2)}</span>}
            <span className="min-w-0 flex-1 break-words text-body font-semibold text-ink">{symbol}
              {name && <span className={book ? 'font-normal' : 'block text-xs font-normal text-ink-3'}>{book ? ' · ' : ''}{name}</span>}
            </span>
            <button type="button" aria-label={`Remove ${symbol}`} onClick={() => remove(symbol)} className="grid size-11 shrink-0 place-items-center text-ink-2"><X size={18} /></button>
          </div>
        );
        return <li key={symbol} className={book ? 'space-y-3' : 'px-[16px] py-[6px]'}>
          {book ? <div>{tickerLabel}{box}</div> : box}
          {book && (held?.has(symbol) ? <p className="text-sub text-ink-2">Already held.<br />Your saved figures will stay as they are.</p> : (
            <div className="grid grid-cols-2 gap-[12px] text-sub font-semibold text-ink">
              <label>Shares<input aria-label={`Shares of ${symbol}`} className={field} inputMode="decimal" value={draft?.quantity ?? holding.quantity ?? ''}
                onChange={e => edit(symbol, 'quantity', e.target.value)} /></label>
              <label>Average price paid<input aria-label={`Average price paid for ${symbol}`} className={field} inputMode="decimal" placeholder={currency ?? ''}
                value={draft?.averageBuyPrice ?? holding.averageBuyPrice ?? ''} onChange={e => edit(symbol, 'averageBuyPrice', e.target.value)} /></label>
            </div>
          ))}
        </li>;
      })}
    </ul>}
    {book && names.length > 0 && !more && <Action block quiet onClick={() => setMore(true)}><Plus size={18} aria-hidden />Add another</Action>}
  </>;
}

function profileChoices(index: number): Answer[] {
  const question = EXPERIENCED_QUESTIONS[index];
  const choices: Answer[] = question.options.map(({ value, label }, i) => ({
    value, icon: options[index][i],
    label: value === 'professional' ? 'Professional' : value === 'track_ai_tech' ? 'Track AI and tech' : label,
    chosenSecond: question.key === 'riskComfort' ? riskLevels(value) : undefined,
  }));
  if (index === 0) choices.unshift({ value: 'new', label: 'New to this', second: 'I have not traded yet', icon: Sprout });
  return choices;
}

const holdChoices: Answer[] = HOLD_TIMES.map((value) => ({
  value, label: HOLD_WORDS[value].label, second: HOLD_WORDS[value].line, picture: <HoldPicture hold={value} />,
}));

const alertChoices = [
  { value: 'names', label: 'My names only', second: 'Risk and price levels on what you own and watch', icon: Bell },
  { value: 'strong', label: 'My names and strong setups', icon: Zap },
  { value: 'off', label: 'Not now', icon: BellOff },
];

/**
 * The goal question's own number. It is asked between what you own (7) and alerts (8), of a signed-in reader only,
 * and takes a number past the others so theirs stay as saved checkpoints hold them.
 */
const GOAL = 10;

export function FirstAnswers({ state, update, held, busy, device, visitor = false, error, notice, back, finish, skipSetup }: {
  state: Setup; update: (state: Setup) => void; held: Set<string> | null;
  busy: boolean;
  /** The answers stay on this device: Solo, or looking around the main site with no account. */
  device: boolean;
  /** Of those two, the one on the main site, where an account is a link away. */
  visitor?: boolean;
  error: ReactNode; notice?: ReactNode;
  back: () => void; finish: (state: Setup) => void; skipSetup: () => void;
}) {
  const [problem, setProblem] = useState('');
  const heading = useRef<HTMLHeadingElement>(null);
  // A setup left on the old time frame question goes on to the next one.
  const first = state.firstQuestion === OLD_TIMEFRAME_AT ? OLD_TIMEFRAME_AT + 1 : state.firstQuestion ?? 0;
  const beginner = state.profile?.tradedBefore === 'no';
  // What this device already had is not asked again (look-around-v3.html, frame 8).
  const have = new Set(state.have ?? []);
  /** A question this run leaves out: one it already has the answer to, and holdings for someone who has never traded. */
  const leftOut = (at: number, newHere: boolean) =>
    at < 8 && !firstRunQuestions({ have, newHere }).some((question) => question.at === at);
  const asked = firstRunQuestions({ have, newHere: beginner, device });
  const total = asked.length;
  const goal = first === GOAL;
  const preview = first === 8 && device;
  const channels = first === 9 && !device;
  // The screen after the last question is not a question, so it is not counted a second time.
  const closing = preview || channels;
  const unsure = firstRunUnsure(first, have);
  const question = EXPERIENCED_QUESTIONS[first];
  const title = goal ? 'Your goal' : ['How experienced are you?', HOLD_QUESTION, 'What matters most?', '',
    'How much risk?', 'Which company sizes?', 'What will you watch?', 'What do you own?',
    visitor ? 'Alerts need an account' : device ? 'Solo cannot message you' : 'Do you want alerts?', 'How can we reach you?'][first];
  const hold = holdTimeOf(state.profile);
  const picked = first === 0 && beginner ? 'new' : first === HOLD_AT ? hold ?? undefined : question && state.profile?.[question.key];

  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView?.({ block: 'nearest' });
    setProblem('');
  }, [first]);

  function move(next: Setup, to: number, back = false) {
    let at = to;
    // Back from alerts is the goal, for a reader who was asked it.
    if (back && first === 8 && !device) at = GOAL;
    else {
      while (leftOut(at, next.profile?.tradedBefore === 'no')) at += back ? -1 : 1;
      // Before alerts comes the goal: optional, and only where there is an account to keep it.
      if (!back && at === 8 && !goal && !device) at = GOAL;
    }
    update({ ...next, firstQuestion: at });
  }
  function commit(next: Setup, beat: Beat, step: number, skip: boolean) {
    const skipped = new Set(next.skipped ?? []);
    const completed = new Set(next.completedSteps);
    if (skip) { skipped.add(beat); completed.delete(step); }
    else { skipped.delete(beat); completed.add(step); }
    return { ...next, skipped: [...skipped], completedSteps: [...completed] };
  }
  function choose(value?: string) {
    let profile: OperatorProfile = { ...state.profile };
    if (first === 0) {
      delete profile.tradedBefore;
      delete profile.experienceLevel;
      if (value) profile.tradedBefore = value === 'new' ? 'no' : 'yes';
    }
    if (first === HOLD_AT) {
      if (value) profile = withHoldTime(profile, value as HoldTime);
      // An older answer no picture stands for is not on the screen, so Skip does not drop it.
      else if (hold) {
        delete profile.investingStyle;
        delete profile.preferredTimeframe;
      }
    } else if (!value) delete profile[question.key];
    else Object.assign(profile, { [question.key]: value === 'new' ? 'beginner' : value });
    const next = { ...state, profile };
    move(first === 4 ? commit(next, 'profile', 2, !Object.keys(profile).length) : next, first + 1);
  }
  function multi(skip = false) {
    const clear = (next: Setup) => { update(next); setProblem(''); };
    if (first === 5) move(commit({ ...state, capTiers: skip ? undefined : state.capTiers ?? [] }, 'markets', 3, skip), 6);
    if (first === 6) {
      const next = commit({ ...state, watchlist: skip ? [] : state.watchlist }, 'watchlist', 4, skip || !state.watchlist.length);
      // Someone who has never traded is not asked what they own. Holdings brought from this device stay.
      move(beginner && !have.has('holdings') ? { ...next, portfolio: [], firstAmounts: undefined } : next, 7);
    }
    if (first === 7) {
      if (!skip) {
        for (const h of state.portfolio) {
          if (held?.has(h.symbol)) continue;
          if (!h.quantity || h.quantity <= 0) return setProblem(`${h.symbol} · ${NO_SHARE_COUNT}`);
          if (state.firstAmounts?.[h.symbol]?.averageBuyPrice && !h.averageBuyPrice) return setProblem(`${h.symbol} needs a positive price or a blank box.`);
        }
      }
      const next = commit({ ...state, portfolio: skip ? [] : state.portfolio, firstAmounts: skip ? undefined : state.firstAmounts }, 'holdings', 5, skip || !state.portfolio.length);
      move(next, 8);
    }
    if (first === 8 && !device) {
      const next = commit({ ...state, alerts: undefined }, 'alerts', 8, true);
      clear(next);
      finish(next);
    }
  }
  function alerts(value: string) {
    const names = value !== 'off';
    const next = commit({ ...state, alerts: {
      strongSetupAlerts: value === 'strong', portfolioRiskAlerts: names, watchlistTriggerAlerts: names,
      signalInvalidationAlerts: false, pushEnabled: false, watchlistMovementAlerts: false,
      portfolioMovementAlerts: false, paperBotAlerts: false, orderApprovalAlerts: false, macroAlerts: false,
      themeAlerts: false, dailyDigest: false,
    } }, 'alerts', 8, false);
    if (names) move(next, 9);
    else finish(next);
  }
  const previous = () => first === 0 ? back() : move(state, goal ? 7 : first - 1, true);
  // Its number among the questions asked: one left out is not counted.
  // The goal is not one of the counted questions: its bar stands where alerts will.
  const count = Math.min(total, 1 + asked.filter(({ at }) => at < (goal ? 8 : first)).length);
  const says = goal ? 'Optional' : closing ? 'Last step' : unsure ? 'Question 1' : `Question ${count} of ${total}`;
  // The one muted line, only where onboarding.html draws it: the first question, holdings, alerts and
  // channels. An answered question shows the hint in its place.
  const hint = Boolean(picked && question);
  const saved = device ? 'Saved on this device' : 'Saved to your account';
  // One sentence to a line (lyra-ux/PATTERNS.md); the last part carries the link.
  const foot = hint ? ['Tap another answer to change it.']
    : channels ? ['Change these in Account, Notifications']
    : first === 0 ? [saved]
    : first === 7 ? ['No price?', 'Leave it blank.', saved]
    : first === 8 && !device ? ['Choose channels and times in Account.', saved]
    : null;
  const footParts = foot?.map((words, i) => i < foot.length - 1 || hint ? words : (
    <>{words} · <Link href="/account/how-it-works" className="inline-flex min-h-11 items-center text-blue-info">How it works</Link></>
  ));
  return <main className="min-h-[100dvh] bg-[var(--lyra-ground)] text-ink">
    <fieldset disabled={busy} className="min-w-0">
      <div data-setup-column className="mx-auto flex min-h-[100dvh] w-full max-w-[375px] flex-col px-4 pb-[max(24px,env(safe-area-inset-bottom))] pt-[max(10px,env(safe-area-inset-top))]">
        {/* Inside the column, which is one screen tall: above it, the strip pushed the last button to the screen's edge. */}
        {notice ? <div className="mb-[8px]">{notice}</div> : null}
        <StepHeader label="Question" step={count} of={total} says={says} onBack={previous}
          onSkip={closing ? undefined : () => goal ? move(state, 8) : question ? choose() : multi(true)} skipLabel="Skip" />
        <section key={first} className="mt-[16px] space-y-[12px]">
          <h1 id="first-heading" ref={heading} tabIndex={-1} className="text-[clamp(1.25rem,6.1vw,1.5rem)] font-bold leading-[1.15] tracking-[-0.025em] outline-none">
            {!closing && <span className="sr-only">{says} · </span>}{title}
          </h1>
          {error}
          {first === 4 && <p className="text-sub text-ink-2">This sets when Lyra flags a holding for review.</p>}
          {goal && <GoalQuestion onNext={() => move(state, 8)} />}
          {first === HOLD_AT && <p className="text-sub text-ink-2"><Sentences plain headline="One tap." lines={['Asked once.']} /></p>}
          {question && <RadioAnswers choices={first === HOLD_AT ? holdChoices : profileChoices(first)} picked={picked} answer={choose} />}
          {first === 5 && <>
            <p className="text-sub text-ink-2"><Sentences plain headline="Pick any." lines={['None picked means every size.']} /></p>
            <Sizes state={state} update={update} />
          </>}
          {(first === 6 || first === 7) && <>
            <p className="text-sub text-ink-2">
              {first === 6 ? 'US or ASX. Add more any time.' : <Sentences plain headline="Add one holding now." lines={['The rest can wait.']} />}
            </p>
            <Names state={state} update={next => { update(next); setProblem(''); }} book={first === 7} held={held} />
            {problem && <p role="alert" className="text-sub text-negative-soft">{problem}</p>}
          </>}
          {preview && <>
            <p className="text-sub text-ink-2">{visitor ? 'Without one, Lyra cannot message you.' : 'It runs on this device only.'}</p>
            <p className={kitLabelClass}>A free account adds</p>
            <ul className={list}>
              {/* The founder's line, "A morning and evening read, and alerts on your names", is true once
                  the reads are switched on for accounts (ACCOUNT_READS_ENABLED). Until then the render's
                  notes give this one. Alerts come from the hourly scan, so the phone line says no more. */}
              <li className={row}><IconTile icon={Send} row /><span>Telegram<span className="block text-xs font-normal text-ink-3">Alerts on your names, and a summary each morning</span></span></li>
              <li className={row}><IconTile icon={Bell} group="discover" row /><span>This phone<span className="block text-xs font-normal text-ink-3">Push alerts when you turn them on</span></span></li>
            </ul>
          </>}
          {first === 8 && !device && (
            <RadioAnswers choices={alertChoices} answer={alerts} picked={state.completedSteps.includes(8) ? (state.alerts?.strongSetupAlerts ? 'strong' : state.alerts?.portfolioRiskAlerts ? 'names' : 'off') : undefined} />
          )}
          {channels && <>
            <p className="text-sub text-ink-2">Pick one, both or neither.</p>
            <OnboardingChannels busy={busy} onContinue={enabled => finish({ ...state, alerts: { ...state.alerts!, pushEnabled: enabled } })} />
          </>}
        </section>
        <footer className="mt-auto pt-6 md:flex md:flex-col">
          {/* An empty watch list leaves on the quiet button, as the render's empty frame draws it. */}
          {first >= 5 && first <= 7 && <Action block quiet={first === 6 && !state.watchlist.length} onClick={() => multi()}>{first === 7 && device ? 'Finish' : 'Continue'}</Action>}
          {preview ? <>
            <Action block onClick={() => finish(state)}>Finish</Action>
            {/* The questions answered so far wait on this device and come along to the account. */}
            <Action quiet block className="mt-[12px]" href={visitor ? '/auth/signup' : 'https://lyra.vivacityai.com.au'}>{visitor ? 'Create a free account' : 'Open Lyra with accounts'}</Action>
          </> : footParts && <p className="mt-[12px] text-xs text-ink-3 md:order-first md:mb-[12px] md:mt-0">
            <Sentences plain headline={footParts[0]} lines={footParts.slice(1)} />
          </p>}
          {/* Solo leaves setup one tap deeper: Back goes to the welcome page and its "Look around first".
              An account has no such door (setup is required for it), so it keeps this one. */}
          {first === 0 && !device && <button type="button" onClick={skipSetup} className="min-h-11 text-sub text-ink-3 underline">Skip setup</button>}
        </footer>
      </div>
    </fieldset>
  </main>;
}
