'use client';

import { ChannelLogo } from '@/components/notifications/ChannelLogo';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import {
  Bell, BookOpen, ChartNoAxesColumnIncreasing, Check, Clock, Cpu, Eye, Flag,
  Flower2, Gauge, Hourglass, Layers, Moon, Plus, Shield, Smartphone, Sprout, Star, Sun, Target,
  TrendingUp, Waves, X, Zap, type LucideIcon,
} from 'lucide-react';
import { Action, IconTile } from '@/components/ScreenKit';
import { StepHeader } from '@/components/ScreenKitForms';
import { OnboardingChannels } from '@/components/notifications/OnboardingChannels';
import { CAP_TIERS } from '@/lib/preferences/profile';
import { DEFAULT_WATCHLIST_ALERT_PCTS, type OnboardingState as Setup, type OperatorProfile } from '@/lib/onboarding';
import type { Beat } from '@/lib/onboarding-beat';
import { NO_SHARE_COUNT } from '@/lib/onboarding-save';
import { thresholdsForRisk } from '@/lib/portfolio-actions';
import { EXPERIENCED_QUESTIONS } from './OperatorProfileForm';
import { TickerLookupInput, type TickerLookup } from './TickerLookupInput';

const options = [
  [ChartNoAxesColumnIncreasing, ChartNoAxesColumnIncreasing, ChartNoAxesColumnIncreasing, Star],
  [Flower2, Waves, TrendingUp, Layers, BookOpen],
  [TrendingUp, Target, Shield, BookOpen, Cpu, Flag],
  [Clock, Sun, Hourglass, Moon, Sprout],
  [Shield, Gauge, TrendingUp, Zap],
];

const list = 'terminal-panel overflow-hidden rounded-panel divide-y divide-line';
const row = 'flex w-full min-h-[56px] items-center gap-3 px-4 py-2 text-left text-body font-semibold text-ink';
const field = 'mt-1 block min-h-12 w-full rounded-cell border border-line-strong bg-panel px-3 text-base font-normal text-ink';
type Answer = { value: string; label: string; second?: string; icon: LucideIcon };

/** Arrows move focus within the list. Only a deliberate activation advances the question. */
function RadioAnswers({ choices, picked, answer }: { choices: Answer[]; picked?: string; answer: (value: string) => void }) {
  const [focus, setFocus] = useState(Math.max(0, choices.findIndex(c => c.value === picked)));
  return (
    <div role="radiogroup" aria-labelledby="first-heading" className={list}>
      {choices.map(({ label, value, second, icon }, i) => (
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
          <IconTile row icon={icon} />
          <span className="min-w-0 flex-1">{label}
            {second && <span className="block text-xs font-normal text-ink-3">{second}</span>}
          </span>
          <span aria-hidden className={`grid size-6 place-items-center rounded-full border ${picked === value ? 'border-blue bg-blue text-white' : 'border-line-strong'}`}>
            {picked === value && <Check size={16} />}
          </span>
        </button>
      ))}
    </div>
  );
}

function Sizes({ state, update }: { state: Setup; update: (state: Setup) => void }) {
  const sizes = state.capTiers ?? [];
  return <div className={list}>
    {CAP_TIERS.map(({ id, label, plain }, i) => {
      const chosen = sizes.includes(id);
      return (
        <button type="button" role="checkbox" aria-checked={chosen} key={id} className={`${row} ${chosen ? 'bg-blue-tint' : ''}`}
          onClick={() => update({ ...state, capTiers: chosen ? sizes.filter(item => item !== id) : [...sizes, id] })}>
          <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-cell bg-blue-tint text-blue-info">
            <span className="rounded-full border border-current" style={{ width: 5 + i * 3.5, height: 5 + i * 3.5 }} />
          </span>
          <span className="min-w-0 flex-1">{id === 'micro' ? 'Penny and micro' : id === 'mega' ? 'Mega' : label}
            <span className="block text-xs font-normal text-ink-3">{plain.replace('worth ', '').replace(/^under/, 'Under').replace(/^over/, 'Over')}</span>
          </span>
          <span aria-hidden className={`grid size-6 shrink-0 place-items-center rounded-[6px] border ${chosen ? 'bg-blue text-white border-blue' : 'border-line-strong'}`}>
            {chosen && <Check size={16} />}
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
  return <>
    {(!book || !names.length || more) && <TickerLookupInput placeholder={book ? 'Ticker' : 'Ticker or company'} onAdd={add} existing={names.map(n => n.symbol)} />}
    {!names.length && !book && <p className="text-sub text-ink-3">No names yet.<br />Add one, or tap Skip.</p>}
    {names.length > 0 && <ul className={book ? 'space-y-3' : list}>
      {names.map(({ symbol, name, currency }, i) => {
        const holding = state.portfolio[i];
        const draft = state.firstAmounts?.[symbol];
        return <li key={symbol} className={book ? 'space-y-3' : 'px-4 py-1'}>
          <div className={`flex items-center justify-between gap-2 ${book ? 'rounded-cell border border-line-strong bg-panel pl-3' : ''}`}>
            {!book && <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-cell bg-blue-tint text-sub font-bold text-blue-info">{symbol.slice(0, 2)}</span>}
            <span className="min-w-0 flex-1 break-words text-body font-semibold text-ink">{symbol}
              {name && <span className={book ? 'font-normal' : 'block text-xs font-normal text-ink-3'}>{book ? ' · ' : ''}{name}</span>}
            </span>
            <button type="button" aria-label={`Remove ${symbol}`} onClick={() => remove(symbol)} className="grid size-11 shrink-0 place-items-center text-ink-2"><X size={18} /></button>
          </div>
          {book && (held?.has(symbol) ? <p className="text-sub text-ink-2">Already held.<br />Your saved figures will stay as they are.</p> : (
            <div className="grid grid-cols-2 gap-3 text-sub font-semibold">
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
  const choices = question.options.map(({ value, label }, i) => {
    const { cutLossPct, takeProfitPct } = thresholdsForRisk(value);
    return {
      value, icon: options[index][i],
      label: value === 'professional' ? 'Professional' : value === 'track_ai_tech' ? 'Track AI and tech' : label,
      second: question.key === 'riskComfort' ? `Flags a holding at a ${Math.abs(cutLossPct)}% fall or a ${takeProfitPct}% gain.` : undefined,
    };
  });
  if (index === 0) choices.unshift({ value: 'new', label: 'New to this', second: 'I have not traded yet', icon: Sprout });
  return choices;
}

const alertChoices = [
  { value: 'names', label: 'My names only', second: 'Risk and price levels on what you own and watch', icon: Eye },
  { value: 'strong', label: 'My names and strong setups', icon: Bell },
  { value: 'off', label: 'Not now', icon: Moon },
];

export function FirstAnswers({ state, update, held, busy, device, error, notice, back, finish, skipSetup }: {
  state: Setup; update: (state: Setup) => void; held: Set<string> | null;
  busy: boolean; device: boolean; error: ReactNode; notice?: ReactNode;
  back: () => void; finish: (state: Setup) => void; skipSetup: () => void;
}) {
  const [problem, setProblem] = useState('');
  const heading = useRef<HTMLHeadingElement>(null);
  const first = state.firstQuestion ?? 0;
  const beginner = state.profile?.tradedBefore === 'no';
  const total = 8 + Number(!device) - Number(beginner);
  const preview = first === 8 && device;
  const channels = first === 9 && !device;
  const question = EXPERIENCED_QUESTIONS[first];
  const title = ['How experienced are you?', 'What is your style?', 'What matters most?', 'Your timeframe?',
    'How much risk?', 'Which company sizes?', 'What will you watch?', 'What do you own?',
    device ? 'Solo cannot message you' : 'Do you want alerts?', 'How can we reach you?'][first];
  const picked = first === 0 && beginner ? 'new' : question && state.profile?.[question.key];

  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView?.({ block: 'nearest' });
    setProblem('');
  }, [first]);

  function move(next: Setup, to: number) {
    update({ ...next, firstQuestion: to === 7 && next.profile?.tradedBefore === 'no' ? 8 : to });
  }
  function commit(next: Setup, beat: Beat, step: number, skip: boolean) {
    const skipped = new Set(next.skipped ?? []);
    const completed = new Set(next.completedSteps);
    if (skip) { skipped.add(beat); completed.delete(step); }
    else { skipped.delete(beat); completed.add(step); }
    return { ...next, skipped: [...skipped], completedSteps: [...completed] };
  }
  function choose(value?: string) {
    const profile: OperatorProfile = { ...state.profile };
    if (first === 0) {
      delete profile.tradedBefore;
      delete profile.experienceLevel;
      if (value) profile.tradedBefore = value === 'new' ? 'no' : 'yes';
    }
    if (!value) delete profile[question.key];
    else Object.assign(profile, { [question.key]: value === 'new' ? 'beginner' : value });
    const next = { ...state, profile };
    move(first === 4 ? commit(next, 'profile', 2, !Object.keys(profile).length) : next, first + 1);
  }
  function multi(skip = false) {
    const clear = (next: Setup) => { update(next); setProblem(''); };
    if (first === 5) move(commit({ ...state, capTiers: skip ? undefined : state.capTiers ?? [] }, 'markets', 3, skip), 6);
    if (first === 6) {
      const next = commit({ ...state, watchlist: skip ? [] : state.watchlist }, 'watchlist', 4, skip || !state.watchlist.length);
      move(beginner ? { ...next, portfolio: [], firstAmounts: undefined } : next, 7);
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
      themeAlerts: false, dailyDigest: false, hourlyDigest: false,
    } }, 'alerts', 8, false);
    if (names) move(next, 9);
    else finish(next);
  }
  const previous = () => first === 0 ? back() : move(state, first === 8 && beginner ? 6 : first - 1);
  const count = Math.min(total, first + 1);
  return <main className="min-h-[100dvh] bg-[var(--lyra-ground)] text-ink">
    {notice}
    <fieldset disabled={busy} className="min-w-0">
      <div className="mx-auto flex min-h-[100dvh] w-full max-w-[375px] flex-col px-4 pb-[max(24px,env(safe-area-inset-bottom))] pt-[max(10px,env(safe-area-inset-top))]">
        <StepHeader label="Question" step={count} of={total} onBack={previous}
          onSkip={preview || channels ? undefined : () => question ? choose() : multi(true)} skipLabel="Skip" />
        <section key={first} className="mt-4 space-y-3">
          <h1 id="first-heading" ref={heading} tabIndex={-1} className="text-[clamp(1.25rem,6.1vw,1.5rem)] font-bold leading-[1.15] tracking-[-0.025em] outline-none">
            <span className="sr-only">Question {count} of {total} · </span>{title}
          </h1>
          {error}
          {question && <RadioAnswers choices={profileChoices(first)} picked={picked} answer={choose} />}
          {picked && question && <p className="text-sub text-ink-2">Tap another answer to change it.</p>}
          {first === 5 && <><p className="text-sub text-ink-2">Pick any, or leave blank for every size.</p><Sizes state={state} update={update} /></>}
          {(first === 6 || first === 7) && <>
            <p className="text-sub text-ink-2">{first === 6 ? 'US or ASX. Add more any time.' : 'You can start with just one holding.'}</p>
            <Names state={state} update={next => { update(next); setProblem(''); }} book={first === 7} held={held} />
            {problem && <p role="alert" className="text-sub text-negative-soft">{problem}</p>}
          </>}
          {preview && <>
            <p className="text-sub text-ink-2">It runs on this device only.<br />A free account adds</p>
            <ul className={list}>
              <li className={row}><ChannelLogo channel="telegram" /><span>Telegram<span className="block text-xs font-normal text-ink-3">Alerts on your names and market updates</span></span></li>
              <li className={row}><IconTile icon={Smartphone} row /><span>This phone<span className="block text-xs font-normal text-ink-3">Push alerts when you turn them on</span></span></li>
            </ul>
          </>}
          {first === 8 && !device && <>
            <RadioAnswers choices={alertChoices} answer={alerts} picked={state.completedSteps.includes(8) ? (state.alerts?.strongSetupAlerts ? 'strong' : state.alerts?.portfolioRiskAlerts ? 'names' : 'off') : undefined} />
            <p className="text-sub text-ink-2">Choose channels and times in Account.</p>
          </>}
          {channels && <>
            <p className="text-sub text-ink-2">Pick one, both or neither.</p>
            <OnboardingChannels busy={busy} onContinue={enabled => finish({ ...state, alerts: { ...state.alerts!, pushEnabled: enabled } })} />
          </>}
        </section>
        <footer className="mt-auto pt-6 md:flex md:flex-col">
          {first >= 5 && first <= 7 && <Action block onClick={() => multi()}>{first === 7 && device ? 'Finish' : 'Continue'}</Action>}
          {preview ? <>
            <Action block onClick={() => finish(state)}>Finish</Action>
            <Action quiet wide className="mt-3" href="https://lyra.vivacityai.com.au">Open Lyra with accounts</Action>
          </> : (first !== 5 && first !== 6) && <p className="text-xs text-ink-3 md:order-first">
            {first === 7 && 'Leave the price blank if unknown. '}{channels ? 'Change these in Account, Notifications' : device ? 'Saved on this device' : 'Saved to your account'} · <Link href="/account/how-it-works" className="inline-flex min-h-11 items-center text-blue-info">How it works</Link>
          </p>}
          {first === 0 && <button type="button" onClick={skipSetup} className="min-h-11 text-sub text-ink-3 underline">Skip setup</button>}
        </footer>
      </div>
    </fieldset>
  </main>;
}
