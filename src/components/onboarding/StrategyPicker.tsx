'use client';

import { useState, useEffect, useId } from 'react';
import {
  getStrategyById,
  getStrategyList,
  type Strategy,
  type StrategyRule,
} from '@/lib/strategy';
import {
  TrendingUp, ChevronDown, Sparkles, ChevronRight, FlaskConical, Gauge, Shield, Target, Waves, Zap,
  createLucideIcon, type IconNode, type LucideIcon,
} from 'lucide-react';
import { Action, SourceLine, Tag, kitLabelClass } from '@/components/ScreenKit';
import { AnswerRow, SetupAnswerFrame } from './SetupAnswerFrame';
import { HoldPicture } from './HoldPicture';
import { HOLD_APPROACH, HOLD_QUESTION, HOLD_TIMES, HOLD_WORDS, type HoldTime } from '@/lib/hold-time';
import type { RiskComfort } from '@/lib/onboarding';
import { formatNumber } from '@/lib/format';
import { gradientSelectedStyle } from '@/lib/gradient';

export interface StrategyValue {
  strategyId: string;
  overrides: StrategyOverrides;
}

export interface StrategyOverrides {
  rsiMin?: number;
  rsiMax?: number;
  volumeRatioMin?: number;
  macdHistoricalTrigger?: boolean;
  priceVsSmaCondition?: 'above' | 'below' | 'near';
  distanceFromLowMax?: number;
  // Plain-English operating profile (drives the recommendation).
  activity?: string;
  risk?: string;
  approach?: string;
  growth?: string;
  [key: string]: unknown;
}

interface StrategyPickerProps {
  value: StrategyValue;
  onChange: (value: StrategyValue) => void;
  onNext?: () => void;
  beginner?: boolean;
  onClose?: () => void;
  saving?: boolean;
  riskComfort?: RiskComfort;
  /** "How long do you hold?" as the first run has it. Not asked again here; null asks it. */
  hold?: HoldTime | null;
  hasSavedStrategy?: boolean;
}

// Keyed by the strategy's actual display NAME (strat.name). 'Oversold Recovery' is the flagship
// preset's real name - it was briefly 'Momentum Recovery', which left this lookup falling back
// to the raw description for the most-recommended strategy.
const PLAIN_SUMMARY: Record<string, string> = {
  'Oversold Recovery': 'A beaten-down stock that is starting to turn back up - catch the early bounce.',
  'Oversold Bounce': 'A stock that has been sold off hard and may snap back sharply.',
  'Trend Continuation': 'A stock already climbing steadily that looks likely to keep going.',
  'Breakout Watch': 'A stock coiling quietly near a key level that could break out soon.',
  'Overextended Risk': 'A stock that has run too hot and may be due for a pullback - a caution flag.',
  'High score, flat momentum': 'Scores well, but momentum is flat.',
  'High Hype, Low Confirmation': 'High score, but trend and volume do not back it yet.',
};

const SUITABILITY: Record<string, { label: string; cls: string }> = {
  low: { label: 'Beginner-friendly', cls: 'border-positive/40 bg-positive-tint text-positive' },
  medium: { label: 'Balanced', cls: 'border-accent-border bg-accent-tint text-accent' },
  high: { label: 'For active traders', cls: 'border-negative/40 bg-negative/10 text-negative' },
};

const RISK_LABEL: Record<string, string> = { low: 'lower risk', medium: 'medium risk', high: 'higher risk' };

// Plain operating-profile questions (no jargon). Answers drive the recommendation.
interface ProfileQuestion {
  key: 'activity' | 'risk' | 'approach' | 'growth';
  prompt: string;
  options: { value: string; label: string }[];
}

const PROFILE_QUESTIONS: ProfileQuestion[] = [
  {
    key: 'activity',
    prompt: 'How active do you want to be?',
    options: [
      { value: 'weekly', label: 'Weekly' },
      { value: 'monthly', label: 'Around monthly' },
      { value: 'few', label: 'A few trades a year' },
    ],
  },
  {
    key: 'risk',
    prompt: 'Your risk appetite?',
    options: [
      { value: 'cautious', label: 'Cautious' },
      { value: 'balanced', label: 'Balanced' },
      { value: 'aggressive', label: 'Aggressive' },
    ],
  },
  {
    key: 'approach',
    prompt: 'Which approach fits you best?',
    options: [
      { value: 'compound', label: 'Cost-average & compound (slow, steady)' },
      { value: 'waves', label: 'Ride momentum waves' },
      { value: 'day', label: 'Active day trading' },
    ],
  },
  {
    key: 'growth',
    // Asked as what the reader can live with, not as a return they are promised (audit V5-019).
    prompt: 'How much up-and-down can you sit through?',
    options: [
      { value: 'steady', label: 'A little' },
      { value: 'moderate', label: 'Some' },
      { value: 'high', label: 'A lot' },
    ],
  },
];

/**
 * Map the plain profile answers to a recommended strategy ID. Match by ID, never display
 * name: the flagship preset was renamed 'Momentum Recovery' -> 'Oversold Recovery' and the
 * old name-based lookup silently returned nothing, so the whole 'waves'/default path
 * recommended no strategy. IDs are stable; names are copy.
 */
function recommendStrategyId(o: StrategyOverrides): string {
  if (o.approach === 'day' || o.risk === 'aggressive' || o.growth === 'high') return 'breakout-watch';
  if (o.approach === 'compound' || o.risk === 'cautious' || o.growth === 'steady') return 'trend-continuation';
  return 'momentum-recovery';
}

export function StrategyPicker(props: StrategyPickerProps) {
  const { value, onChange, onNext, beginner = false } = props;
  const [showAdvanced, setShowAdvanced] = useState(false);
  const list = getStrategyList();
  const selectedStrategy = getStrategyById(value.strategyId);

  if (!selectedStrategy) {
    return <div className="text-ink-3">Strategy not found</div>;
  }

  const questions = beginner
    ? PROFILE_QUESTIONS.map((q) => q.key === 'approach' ? { ...q, options: q.options.filter((o) => o.value !== 'day') } : q)
    : PROFILE_QUESTIONS;
  const answeredProfile = questions.filter((q) => Boolean(value.overrides[q.key])).length;
  const profileComplete = answeredProfile === questions.length;
  // One answer is not enough to call anything a match, and none at all certainly is not.
  const hasMatch = answeredProfile >= 2;

  if (props.onClose && onNext) {
    return <StrategyQuestions {...props} onClose={props.onClose} onNext={onNext} selected={selectedStrategy} />;
  }

  // Gradient throughline: sample the Lyra brand gradient across every option pill
  // in the step so the SELECTED pills form one continuous blue->orange sweep.
  const profileOffsets: number[] = [];
  let profileAcc = 0;
  for (const q of questions) {
    profileOffsets.push(profileAcc);
    profileAcc += q.options.length;
  }
  const profileTotal = profileAcc;

  const handleProfileChange = (key: ProfileQuestion['key'], val: string) => {
    const overrides = { ...value.overrides, [key]: val };
    const recId = recommendStrategyId(overrides);
    const rec = list.find((s) => s.id === recId);
    onChange({ strategyId: rec?.id ?? value.strategyId, overrides });
  };

  const handlePickSpecific = (strategyId: string) => {
    onChange({ ...value, strategyId });
  };

  const handleOverrideChange = (k: keyof StrategyOverrides, v: unknown) => {
    onChange({ ...value, overrides: { ...value.overrides, [k]: v } });
  };

  const activeSummary = buildRuleSummary(selectedStrategy, value.overrides);

  return (
    <div data-setup-form className="space-y-3">
      <p className="flex items-start gap-1.5 text-xs leading-snug text-ink-2">
        <TrendingUp className="mt-px shrink-0 text-blue-focus" size={14} />
        <span>Tell us how you operate and Lyra tunes what it watches for - plain questions, no jargon. Change it anytime. (Research software, not advice.)</span>
      </p>

      {/* Plain operating-profile questions */}
      <div className="space-y-2">
        {questions.map((q, qi) => {
          const current = value.overrides[q.key] as string | undefined;
          return (
            <div key={q.key}>
              <p className={`mb-1 ${kitLabelClass}`}>{q.prompt}</p>
              <div className="flex flex-wrap gap-1.5">
                {q.options.map((o, oi) => {
                  const sel = current === o.value;
                  const t = profileTotal > 1 ? (profileOffsets[qi] + oi) / (profileTotal - 1) : 0;
                  return (
                    <button
                      key={o.value}
                      type="button"
                      onClick={() => handleProfileChange(q.key, o.value)}
                      aria-pressed={sel}
                      style={sel ? gradientSelectedStyle(t) : undefined}
                      className={`min-h-11 rounded-cell border px-2.5 py-1 text-xs leading-tight transition ${
                        sel
                          ? ''
                          : 'border-line-strong bg-panel text-ink-2 hover:border-line-hair hover:text-ink'
                      }`}
                    >
                      {o.label}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      {/* Recommendation derived from the answers */}
      {!hasMatch && (
        <p className="rounded-cell border border-line bg-chrome p-3 text-xs leading-snug text-ink-2">
          Answer two of these and Lyra suggests a strategy. Until then it uses its standard one, {selectedStrategy.name}.
        </p>
      )}
      {hasMatch && (
      <section className={`rounded-cell border p-3 ${profileComplete ? 'border-accent/60 bg-accent-tint/60' : 'border-line bg-chrome'}`}>
        <div className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-1.5">
            <Sparkles size={13} className="text-accent" />
            <span className={kitLabelClass}>
              {profileComplete ? 'Recommended for you' : 'Your match so far'}
            </span>
          </span>
          <span className={`shrink-0 rounded-full border px-2 py-0.5 text-xs font-semibold ${SUITABILITY[selectedStrategy.riskLevel]?.cls ?? 'border-line-strong text-ink-3'}`}>
            {SUITABILITY[selectedStrategy.riskLevel]?.label ?? selectedStrategy.riskLevel}
          </span>
        </div>
        <p className="mt-1.5 text-sm font-semibold text-ink">{selectedStrategy.name}</p>
        <p className="mt-0.5 text-xs leading-snug text-ink-2">{PLAIN_SUMMARY[selectedStrategy.name] ?? selectedStrategy.description}</p>
        {!profileComplete && (
          <p className="mt-1.5 text-xs text-ink-3">Answer the questions above to lock in your best-fit strategy.</p>
        )}
      </section>
      )}

      {/* Advanced: pick a specific strategy + fine-tune rules */}
      <section className="space-y-3">
        <button
          type="button"
          onClick={() => setShowAdvanced(!showAdvanced)}
          className="flex min-h-[44px] w-full items-center justify-between rounded-cell border border-line-strong bg-panel px-3 py-2 text-left transition hover:border-line-hair"
        >
          <span className={kitLabelClass}>
            Advanced - pick a specific strategy &amp; fine-tune (optional)
          </span>
          <ChevronDown size={14} className={`text-ink-3 transition-transform ${showAdvanced ? 'rotate-180' : ''}`} />
        </button>

        {showAdvanced && (
          <div className="space-y-4 rounded-cell border border-line bg-chrome p-3">
            <div className="grid gap-2 sm:grid-cols-2">
              {list.map((strat) => {
                const sel = value.strategyId === strat.id;
                return (
                  <button
                    key={strat.id}
                    type="button"
                    onClick={() => handlePickSpecific(strat.id)}
                    className={`rounded-cell border p-3 text-left transition ${
                      sel ? 'border-accent bg-accent-tint/80' : 'border-line-strong bg-panel hover:border-line-hair'
                    }`}
                  >
                    <p className={`text-sm font-semibold ${sel ? 'text-accent' : 'text-ink'}`}>{strat.name}</p>
                    <p className="mt-1 text-xs leading-snug text-ink-2">{PLAIN_SUMMARY[strat.name] ?? strat.description}</p>
                    <p className="mt-1.5 font-mono text-xs text-ink-3">
                      {beginner ? '' : 'Win rate not measured yet · '}{RISK_LABEL[strat.riskLevel] ?? strat.riskLevel}
                    </p>
                  </button>
                );
              })}
            </div>

            <div>
              <p className={kitLabelClass}>What it looks for</p>
              <p className="mt-1 font-mono text-sm text-ink-title">{activeSummary}</p>
            </div>
            {renderThresholdControls(selectedStrategy, value.overrides, handleOverrideChange)}

            {!beginner && <div className="grid gap-2 sm:grid-cols-3">
              {[
                ['Win rate', 'Not measured yet', 'text-ink-3'],
                ['Avg return', 'Not measured yet', 'text-ink-3'],
                ['Max drawdown', 'Not measured yet', 'text-ink-3'],
              ].map(([label, val, tone]) => (
                <div key={label} className="rounded-cell border border-line-strong bg-well p-2.5">
                  <p className={kitLabelClass}>{label}</p>
                  <p className={`mt-1 font-mono text-sm font-semibold tabular-nums ${tone}`}>{val}</p>
                </div>
              ))}
            </div>}
            {!beginner && <p className="text-xs leading-snug text-ink-3">
              No backtest has run on this strategy yet, so Lyra shows no win rate, return or drawdown for
              it rather than a made-up one. Its measured record appears once there is one.
            </p>}
          </div>
        )}
      </section>

      {onNext && (
        <button
          data-setup-primary
          onClick={onNext}
          type="button"
          className="min-h-[44px] w-full rounded-cell bg-[image:var(--lyra-cta-gradient)] px-4 py-2.5 text-sm font-semibold text-white shadow-[0_10px_24px_-10px_rgba(67,209,139,0.55)] transition hover:brightness-110"
        >
          Continue
        </button>
      )}
    </div>
  );
}

/**
 * Audit V4-092: distanceFromLow is already a percent in strategy.ts (12 = within 12% of the low), so
 * it is shown and saved as that number. A choice saved before this fix was a fraction (0.12); it is
 * read back as the percent it meant. The box only takes whole percents, so no real choice is under 1.
 */
export function distancePercent(value: number): number {
  return value > 0 && value < 1 ? Math.round(value * 100) : value;
}

function buildRuleSummary(strategy: Strategy, overrides: StrategyOverrides): string {
  const parts: string[] = [];

  const rsiRule = strategy.rules.find((r) => r.field === 'rsi');
  if (rsiRule && rsiRule.operator === 'between' && Array.isArray(rsiRule.value)) {
    const min = overrides.rsiMin ?? rsiRule.value[0];
    const max = overrides.rsiMax ?? rsiRule.value[1];
    parts.push(`RSI ${min}-${max}`);
  }

  const volRule = strategy.rules.find((r) => r.field === 'volumeRatio');
  if (volRule) {
    const minVol = overrides.volumeRatioMin !== undefined ? overrides.volumeRatioMin : volRule.operator === 'gte' ? (volRule.value as number) : 0;
    parts.push(`Vol >= ${minVol}x`);
  }

  const histRule = strategy.rules.find((r) => r.field === 'histDelta');
  if (histRule) {
    if (histRule.operator === 'gt' && histRule.value === 0) parts.push('MACD rising');
    else if (histRule.operator === 'lt' && histRule.value === 0) parts.push('MACD falling');
  }

  const priceVsMaRule = strategy.rules.find((r) => r.field === 'priceVsSma200');
  if (priceVsMaRule) {
    if (priceVsMaRule.operator === 'gt') parts.push('above 200MA');
    else if (priceVsMaRule.operator === 'lt') parts.push('below 200MA');
  }

  const distRule = strategy.rules.find((r) => r.field === 'distanceFromLow');
  if (distRule && distRule.operator === 'lte') {
    const maxDist = distancePercent(overrides.distanceFromLowMax ?? (distRule.value as number));
    parts.push(`within ${maxDist.toFixed(0)}% of low`);
  }

  return parts.length > 0 ? parts.join(' · ') : 'No active rules';
}

/**
 * A number box that says what it did. It used to change 999 to 100 and -5 to 1 without a word, drop
 * letters silently, and take a low RSI above the high one (audit V5-021). A refused entry leaves the
 * rule as it was and says why under the box.
 */
export function NumberField({
  value,
  onCommit,
  min,
  max,
  step,
  className,
  label,
  refuse,
}: {
  value: number;
  onCommit: (n: number) => void;
  min?: number;
  max?: number;
  step?: number;
  className?: string;
  /** The box's name for a screen reader. */
  label: string;
  /** A reason this figure cannot be used, or null. Checked after the range. */
  refuse?: (n: number) => string | null;
}) {
  const noteId = useId();
  const decimal = Boolean(step && step < 1);
  const [raw, setRaw] = useState(String(value));
  const [why, setWhy] = useState<string | null>(null);
  useEffect(() => setRaw(String(value)), [value]);

  /**
   * What a typed figure is: usable, or not and why. "Too low" and "on the wrong side of the other
   * box" are held until the box is left, since 7 is only the start of typing 70.
   */
  const judge = (text: string): { n: number } | { why: string; onLeave: boolean } | null => {
    if (text === '' || text === '.') return null;
    if (!decimal && text.includes('.')) return { why: 'Whole numbers only.', onLeave: false };
    const n = decimal ? parseFloat(text) : parseInt(text, 10);
    if (Number.isNaN(n)) return null;
    if (max !== undefined && n > max) return { why: `Highest allowed is ${max}.`, onLeave: false };
    if (min !== undefined && n < min) return { why: `Lowest allowed is ${min}.`, onLeave: true };
    const refused = refuse?.(n) ?? null;
    return refused ? { why: refused, onLeave: true } : { n };
  };

  return (
    <div>
      <input
        type="text"
        inputMode={decimal ? 'decimal' : 'numeric'}
        aria-label={label}
        aria-invalid={why ? true : undefined}
        aria-describedby={why ? noteId : undefined}
        value={raw}
        onChange={(e) => {
          let v = e.target.value;
          if (v.includes('-')) return setWhy(min !== undefined ? `Lowest allowed is ${min}.` : 'Numbers only.');
          if (!/^\d*\.?\d*$/.test(v)) return setWhy('Numbers only.'); // digits + optional single dot only
          v = v.replace(/^0+(?=\d)/, ''); // strip leading zeros, keep "0" and "0."
          setRaw(v);
          const judged = judge(v);
          if (judged && 'n' in judged) onCommit(judged.n);
          setWhy(judged && 'why' in judged && !judged.onLeave ? judged.why : null);
        }}
        onBlur={() => {
          // Whatever was refused or left empty, the box goes back to the figure in force, and a
          // refusal stays on screen to say so.
          const judged = judge(raw);
          setWhy(judged && 'why' in judged ? judged.why : null);
          setRaw(String(value));
        }}
        className={className}
      />
      {why && (
        <p id={noteId} role="alert" className="mt-1 text-xs leading-snug text-negative">
          {why} Still using {value}.
        </p>
      )}
    </div>
  );
}

function renderThresholdControls(
  strategy: Strategy,
  overrides: StrategyOverrides,
  onChange: (key: keyof StrategyOverrides, val: unknown) => void,
): React.ReactNode {
  const rsiRule = strategy.rules.find((r) => r.field === 'rsi');
  const volRule = strategy.rules.find((r) => r.field === 'volumeRatio');
  const distRule = strategy.rules.find((r) => r.field === 'distanceFromLow');

  const controls: React.ReactNode[] = [];

  if (rsiRule && rsiRule.operator === 'between' && Array.isArray(rsiRule.value)) {
    const bounds = rsiRule.value as number[];
    const min = (overrides.rsiMin as number) ?? bounds[0];
    const max = (overrides.rsiMax as number) ?? bounds[1];
    controls.push(
      <div key="rsi" className="space-y-2">
        <label className="block text-xs font-semibold uppercase tracking-[0.12em] text-ink-3">RSI range (momentum, 0-100)</label>
        <div className="grid grid-cols-2 gap-2">
          <NumberField label="RSI low" refuse={(v) => (v >= max ? 'The low must be under the high.' : null)} value={min} min={0} max={100} onCommit={(v) => onChange('rsiMin', v)} className="min-h-11 w-full rounded-control border border-line-strong bg-well px-3 font-mono text-body text-ink" />
          <NumberField label="RSI high" refuse={(v) => (v <= min ? 'The high must be over the low.' : null)} value={max} min={0} max={100} onCommit={(v) => onChange('rsiMax', v)} className="min-h-11 w-full rounded-control border border-line-strong bg-well px-3 font-mono text-body text-ink" />
        </div>
      </div>,
    );
  }

  if (volRule) {
    const defaultVal = volRule.operator === 'gte' ? (volRule.value as number) : 0.8;
    const val = (overrides.volumeRatioMin as number) ?? defaultVal;
    controls.push(
      <div key="volume" className="space-y-2">
        <label className="block text-xs font-semibold uppercase tracking-[0.12em] text-ink-3">Volume vs average</label>
        <NumberField label="Volume vs average" value={val} min={0.5} max={2} step={0.1} onCommit={(v) => onChange('volumeRatioMin', v)} className="min-h-11 w-full rounded-control border border-line-strong bg-well px-3 font-mono text-body text-ink" />
        <p className="text-xs text-ink-3">{formatNumber(val, 2)}x of normal volume</p>
      </div>,
    );
  }

  if (distRule && distRule.operator === 'lte') {
    const val = distancePercent((overrides.distanceFromLowMax as number) ?? (distRule.value as number));
    controls.push(
      <div key="distance" className="space-y-2">
        <label className="block text-xs font-semibold uppercase tracking-[0.12em] text-ink-3">How close to its recent low (%)</label>
        <NumberField label="How close to its recent low, percent" value={Math.round(val)} min={0} max={50} onCommit={(v) => onChange('distanceFromLowMax', v)} className="min-h-11 w-full rounded-control border border-line-strong bg-well px-3 font-mono text-body text-ink" />
        <p className="text-xs text-ink-3">within {val.toFixed(0)}% of its recent low</p>
      </div>,
    );
  }

  return controls.length > 0 ? <div className="space-y-3">{controls}</div> : <p className="text-xs text-ink-3">No adjustable rules for this strategy.</p>;
}

export type { StrategyRule };

const REPLAY_RISK = { conservative: 'cautious', balanced: 'balanced', aggressive: 'aggressive', experimental: 'aggressive' };

/** A ring of radius r: how much up-and-down, as onboarding-strategy.html draws it, small to large. */
const ring = (r: number) => createLucideIcon(`Ring${r}`, [['circle', { cx: '12', cy: '12', r: String(r), key: 'ring' }]] as IconNode);

const REPLAY_ICON: Record<string, LucideIcon> = {
  steady: ring(2), moderate: ring(6), high: ring(10),
};

/** Risk and how long the reader holds are asked once, in the first run, and read here. How long is asked only of a reader who has not said. */
type AskedKey = 'hold' | 'growth';
const VOLATILITY = PROFILE_QUESTIONS.find((question) => question.key === 'growth')!.options;

const MATCH_LINES: Record<string, string> = {
  'Oversold Recovery': 'A beaten-down share that is starting to turn back up.',
  'Oversold Bounce': 'A share that sold off hard and could bounce back.',
  'Trend Continuation': 'A share that has been climbing steadily.',
  'Breakout Watch': 'A share moving in a narrow range near a key level.',
  'Overextended Risk': 'A caution flag for a share that rose unusually fast.',
  'High score, flat momentum': 'Scores well, but momentum is flat.',
  'High Hype, Low Confirmation': 'High score, but trend and volume do not back it yet.',
};

/** All seven as the render's list draws them: an icon and a short line. Keyed by id: names are copy. */
const SET_ROW: Record<string, { line: string; icon: LucideIcon }> = {
  'momentum-recovery': { line: 'Beaten down, starting to turn', icon: TrendingUp },
  'oversold-bounce': { line: 'Sold off hard, may snap back', icon: Zap },
  'trend-continuation': { line: 'Climbing steadily', icon: Waves },
  'breakout-watch': { line: 'Coiling near a key level', icon: Target },
  'overextended-risk': { line: 'Run too hot: a caution flag', icon: Shield },
  // The render draws "Earnings Caution, strong but earnings are near" with a calendar. Lyra has no
  // earnings dates for these names (renamed 17 Dec), so the line and icon say what the rules check.
  'earnings-caution': { line: 'Scores well, but momentum is flat', icon: Gauge },
  'high-hype-low-confirmation': { line: 'High score, but trend and volume do not back it yet', icon: FlaskConical },
};

const ROW = 'flex min-h-[56px] items-center gap-[12px] px-[16px]';

function StrategyQuestions({ value, onChange, onClose, onNext, selected, riskComfort, hold = null, beginner = false, saving, hasSavedStrategy }: StrategyPickerProps & {
  selected: Strategy;
  onClose: () => void;
  onNext: () => void;
}) {
  const asked: AskedKey[] = hold ? ['growth'] : ['hold', 'growth'];
  const [index, setIndex] = useState(0);
  const [all, setAll] = useState(false);
  const [specific, setSpecific] = useState(false);
  /** The hold answer tapped here. An approach saved in the old words is none of the pictures, so it marks none. */
  const [said, setSaid] = useState<HoldTime | null>(null);
  /** A set tapped in All seven. It is saved once the page holds it, as the save reads the page's answers. */
  const [using, setUsing] = useState<string | null>(null);
  const [initial] = useState(value);
  useEffect(() => {
    if (using === null || value.strategyId !== using) return;
    setUsing(null);
    onNext();
  }, [using, value.strategyId, onNext]);
  const existing = hasSavedStrategy ?? (initial.strategyId !== 'momentum-recovery' || Object.keys(initial.overrides).length > 0);
  const current = asked[index];
  const fromFirstRun = riskComfort ? REPLAY_RISK[riskComfort] : undefined;
  const presets = getStrategyList();
  const common = { label: 'How you pick a name', counts: 'Question' as const, total: asked.length, saving };

  if (current) {
    function answer(taken: StrategyOverrides) {
      // Only what the reader taps is saved. The first-run answers feed the match and are never
      // written for them; one saved here before is read only when the first run has none.
      const approach = hold ? HOLD_APPROACH[hold] : taken.approach;
      const match = { ...taken, risk: fromFirstRun ?? taken.risk, approach: beginner && approach === 'day' ? 'waves' : approach };
      onChange({ strategyId: recommendStrategyId(match), overrides: taken });
      setSpecific(false);
      setIndex(index + 1);
    }
    function answerHold(choice: HoldTime) {
      const { approach: _before, ...rest } = value.overrides;
      const kept = HOLD_APPROACH[choice];
      setSaid(choice);
      answer(kept ? { ...rest, approach: kept } : rest);
    }
    return (
      <SetupAnswerFrame {...common} close={onClose} title={current === 'hold' ? HOLD_QUESTION : 'How much volatility?'} step={index + 1} back={index === 0 ? onClose : () => setIndex(index - 1)}>
        <ul className="terminal-panel overflow-hidden rounded-card">
          {current === 'hold'
            ? HOLD_TIMES.map((time) => (
              <AnswerRow key={time} name={HOLD_WORDS[time].label} second={HOLD_WORDS[time].line} picture={<HoldPicture hold={time} />}
                picked={said === time} onClick={() => answerHold(time)} />
            ))
            : VOLATILITY.map(({ value: key, label: name }) => (
              <AnswerRow key={key} name={name} icon={REPLAY_ICON[key]}
                picked={value.overrides.growth === key} onClick={() => answer({ ...value.overrides, growth: key })} />
            ))}
        </ul>
        {existing && index === 0 && (
          <button type="button" className="inline-flex min-h-11 items-center justify-between gap-2 text-left text-sub text-blue-info"
            onClick={() => { onChange(initial); setSpecific(true); setIndex(asked.length); }}>
            Current choice · {getStrategyById(initial.strategyId)?.name} <ChevronRight aria-hidden size={16} />
          </button>
        )}
      </SetupAnswerFrame>
    );
  }
  if (all) {
    // A tap uses the set, as the render says: no second screen to confirm it.
    return (
      <SetupAnswerFrame {...common} title="All seven" sub="Tap one to use it" step={asked.length} done back={() => setAll(false)}>
        <ul className="terminal-panel overflow-hidden rounded-card">
          {presets.map((preset) => (
            <AnswerRow key={preset.id} name={preset.name} second={SET_ROW[preset.id]?.line ?? preset.description} icon={SET_ROW[preset.id]?.icon}
              picked={preset.id === value.strategyId} onClick={() => {
                onChange({ ...value, strategyId: preset.id });
                setUsing(preset.id);
              }} />
          ))}
        </ul>
        <SourceLine />
      </SetupAnswerFrame>
    );
  }
  return (
    <SetupAnswerFrame {...common} title={selected.name} eyebrow={specific ? 'Your choice' : 'Your match'}
      step={asked.length} done back={() => setIndex(specific ? 0 : asked.length - 1)}
      note="Research, not advice · Change it any time" action={<Action block disabled={saving} onClick={onNext}>{saving ? 'Saving…' : 'Use this'}</Action>}>
      <p className="text-body text-ink-2">{MATCH_LINES[selected.name] ?? selected.description}</p>
      <ul className="terminal-panel overflow-hidden rounded-card">
        <li className={`${ROW} border-b border-line`}>
          <span className="min-w-0 flex-1 text-body font-semibold">Fits</span>
          <Tag>{SUITABILITY[selected.riskLevel].label}</Tag>
        </li>
        <li className={`${ROW} border-b border-line`}>
          <span className="min-w-0 flex-1 text-body font-semibold">Track record</span>
          <span className="text-body text-ink-3">Not measured yet</span>
        </li>
        <li>
          <button type="button" onClick={() => setAll(true)}
            className={`${ROW} w-full text-left text-body font-semibold hover:bg-well focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue`}>
            <span className="min-w-0 flex-1">See all seven</span>
            <ChevronRight size={16} aria-hidden className="shrink-0 text-ink-3" />
          </button>
        </li>
      </ul>
    </SetupAnswerFrame>
  );
}
