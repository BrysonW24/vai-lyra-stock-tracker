'use client';

import { missingLine } from '@/lib/reading-words';
import type { ActionState, PortfolioHolding, SignalRow, TickerSetting } from '@/types/scanner';
import { toneClass } from '@/lib/format';
import { useDirectCalls } from '@/components/DirectCalls';
import { changeText, FIRST_SCAN, isKnown, NO_CHANGE, NO_SCORE_YET } from '@/lib/score-words';
import { ScoreLabel } from '@/components/track-record/ScoreLabel';

/** Human label + tone for the backend-owned action state. */
const ACTION_META: Record<ActionState, { label: string; tone: 'good' | 'warn' | 'bad' | 'neutral' }> = {
  buy_review: { label: 'Setup open', tone: 'good' },
  watch: { label: 'Watch', tone: 'neutral' },
  hold: { label: 'No signal', tone: 'neutral' },
  do_not_add: { label: 'Weakening', tone: 'warn' },
  trim_review: { label: 'Extended', tone: 'warn' },
  sell_review: { label: 'Setup broken', tone: 'bad' },
  invalidated: { label: 'Invalidated', tone: 'bad' },
};

const TONE_CLASS: Record<'good' | 'warn' | 'bad' | 'neutral', string> = {
  good: 'border-positive/40 bg-positive-tint text-positive',
  warn: 'border-accent-border bg-accent-tint text-accent',
  bad: 'border-negative/50 bg-negative/10 text-negative-soft',
  neutral: 'border-line-strong bg-panel text-ink-2',
};

// max points per component in the momentum-recovery_v1 model (sums to 100).
const BREAKDOWN_LABELS: { key: keyof SignalRow['scoreBreakdown']; label: string; max: number }[] = [
  { key: 'rsiScore', label: 'RSI', max: 25 },
  { key: 'macdScore', label: 'MACD', max: 30 },
  { key: 'priceLocationScore', label: 'Price', max: 15 },
  { key: 'trendScore', label: 'Trend', max: 15 },
  { key: 'volumeScore', label: 'Volume', max: 15 },
];

function fmt(value: number, digits = 1): string {
  return Number.isFinite(value) ? value.toFixed(digits) : '-';
}

interface HoldingSetupSlideProps {
  signal: SignalRow;
  holding?: PortfolioHolding;
  ticker?: TickerSetting;
  /** False where the row that opens this slide already carries the label. */
  scoreLabel?: boolean;
}

/** "at 72/100, with a +3 point change since the previous read." - or its first scan, no change, or no score yet. */
function readWords(signal: Pick<SignalRow, 'score' | 'scoreDelta'>): string {
  if (!isKnown(signal.score)) return `with ${NO_SCORE_YET}.`;
  if (!isKnown(signal.scoreDelta)) return `at ${signal.score}/100, its ${FIRST_SCAN}.`;
  if (Math.round(signal.scoreDelta) === 0) return `at ${signal.score}/100, with ${NO_CHANGE} since the previous read.`;
  return `at ${signal.score}/100, with a ${changeText(signal.scoreDelta, signal.score)} point change since the previous read.`;
}

export function HoldingSetupSlide({ signal, ticker, scoreLabel = true }: HoldingSetupSlideProps) {
  const direct = useDirectCalls();
  const action = ACTION_META[signal.actionState] ?? ACTION_META.watch;
  // The step-to-take words only where a direct call is allowed (row 609, check 8); a measured reading otherwise.
  const label = direct ? ({ buy_review: 'Buy · review', do_not_add: 'Do not add', hold: 'Hold' }[signal.actionState as 'hold'] ?? action.label) : action.label;
  const showsRuleView = direct && label !== action.label;
  const breakdown = signal.scoreBreakdown;
  const triggered = signal.explanation?.triggeredBecause?.slice(0, 3) ?? [];

  // Real metric values that tie straight to the chart - keeps the slide informative
  // even when the recovery setup scores low (e.g. a name trading near its highs).
  const metrics = [
    { label: 'RSI', value: fmt(signal.rsi) },
    { label: 'MACD', value: fmt(signal.macdHistogram, 2) },
    { label: 'Price', value: `$${fmt(signal.close, 2)}` },
    { label: 'Vol', value: `${fmt(signal.volumeRatio, 2)}x` },
    { label: 'vs low', value: `${fmt(signal.distanceFromLow, 0)}%` },
  ];
  const watchItems = [
    ...(signal.explanation?.missingConfirmation ?? []).map((line) => missingLine(line, signal)),
    ...(signal.explanation?.riskNotes ?? []),
  ].slice(0, 3);

  return (
    <div className="flex h-full flex-col gap-2.5 rounded-cell border border-line bg-panel-deep p-3">
      {/* Action + score header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className={`rounded border px-2 py-0.5 font-mono text-xs font-semibold ${TONE_CLASS[action.tone]}`}>
          {label}
        </span>
        <span className="font-mono text-xs text-ink-3">
          {isKnown(signal.score) ? (
            <>
              Setup <span className="text-sm font-semibold text-ink">{signal.score}</span>/100{' '}
              <span className={toneClass(signal.scoreDelta)}>{changeText(signal.scoreDelta, signal.score)}</span>
            </>
          ) : (
            'No score yet'
          )}
        </span>
      </div>
      {scoreLabel && isKnown(signal.score) ? <ScoreLabel /> : null}

      {showsRuleView && (
        <div className="space-y-0.5 text-xs text-ink-3">
          <p>This is a view on your own rule, not personal advice.</p>
          <p>
            Why this label: the scanner marked this {signal.status.replaceAll('_', ' ')} {readWords(signal)}
            The action wording follows that scanner state.
          </p>
        </div>
      )}

      {ticker ? (
        <p className="font-mono text-xs uppercase tracking-[0.1em] text-ink-dim">
          {ticker.sector} · {ticker.industry} · {signal.lifecycleState.replaceAll('_', ' ')}
        </p>
      ) : null}

      {/* Real metric values (match the live chart) */}
      <div className="grid grid-cols-3 gap-1.5 font-mono sm:grid-cols-5">
        {metrics.map((metric) => (
          <div key={metric.label} className="rounded-cell border border-line bg-panel px-1.5 py-1">
            <p className="text-xs uppercase tracking-wide text-ink-dim">{metric.label}</p>
            <p className="mt-0.5 text-xs text-ink-title">{metric.value}</p>
          </div>
        ))}
      </div>

      {/* Score breakdown bars - points out of each component's max (sums to /100) */}
      <div className="space-y-1">
        {BREAKDOWN_LABELS.map((entry) => {
          // A part the engine did not store draws no bar and reads "-", never 0.
          const value = breakdown[entry.key];
          const pct = isKnown(value) ? Math.min(100, (Math.max(0, value) / entry.max) * 100) : 0;
          return (
            <div key={entry.key} className="flex items-center gap-2">
              <span className="w-12 shrink-0 font-mono text-xs text-ink-3">{entry.label}</span>
              <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-line/70">
                <span className="block h-full rounded-full bg-accent" style={{ width: `${pct}%` }} />
              </span>
              <span className="w-11 shrink-0 text-right font-mono text-xs text-ink-2">
                {isKnown(value) ? Math.round(value) : '-'}/{entry.max}
              </span>
            </div>
          );
        })}
      </div>

      {/* Why this setup */}
      {triggered.length > 0 ? (
        <div>
          <p className="mb-1 font-mono text-xs uppercase tracking-[0.12em] text-positive">Why this setup</p>
          <ul className="space-y-0.5">
            {triggered.map((reason) => (
              <li key={reason} className="flex gap-1.5 text-xs leading-snug text-ink-title">
                <span className="text-positive">▸</span>
                <span>{reason}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {/* Still needs / risks */}
      {watchItems.length > 0 ? (
        <div>
          <p className="mb-1 font-mono text-xs uppercase tracking-[0.12em] text-accent">Watch / risks</p>
          <ul className="space-y-0.5">
            {watchItems.map((note) => (
              <li key={note} className="flex gap-1.5 text-xs leading-snug text-ink-2">
                <span className="text-accent">!</span>
                <span>{note}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
