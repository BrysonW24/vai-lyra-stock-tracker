'use client';

import Link from 'next/link';
import { Action, GroupLabel, HeadlineFigure } from '@/components/ScreenKit';
import { formatSignedPercent, formatVolumeRatio } from '@/lib/format';
import { buildScoreBreakdown } from '@/lib/score-breakdown';
import { MIN_SAMPLE_FOR_CONFIDENCE, WIN_THRESHOLD_PCT, dateWithAge, type TrackRecordGroup } from '@/lib/track-record';
import type { ScoreBreakdown, SignalRow, SignalStatus } from '@/types/scanner';

/** The track record as the opened name needs it: read once, on the first name opened. */
export type StatusRecord =
  | { kind: 'loading' }
  | { kind: 'error' }
  | { kind: 'ready'; measured: boolean; groups: TrackRecordGroup[]; to: string | null };

const STATUS_WORD: Record<SignalStatus, string> = {
  strong_setup: 'Strong',
  watchlist_setup: 'Forming',
  weakening: 'Weakening',
  overextended: 'Overextended',
  invalidated: 'Invalidated',
  no_signal: 'No setup',
};

/** The same status in a sentence: "strong setups", "forming setups". */
const STATUS_PLURAL: Record<SignalStatus, string> = {
  strong_setup: 'strong setups',
  watchlist_setup: 'forming setups',
  weakening: 'weakening setups',
  overextended: 'overextended names',
  invalidated: 'invalidated setups',
  no_signal: 'names with no setup',
};

/** The engine's five score parts, in its own order, each named in plain words with the reading behind it. */
const FACTOR: Record<keyof ScoreBreakdown, { name: string; reading: (signal: SignalRow) => string }> = {
  rsiScore: { name: 'Selling pressure', reading: (s) => `RSI ${s.rsi.toFixed(0)}` },
  macdScore: { name: 'Momentum', reading: (s) => `MACD ${s.macdState.toLowerCase()}` },
  priceLocationScore: { name: 'Against its 60-day low', reading: (s) => `${s.distanceFromLow.toFixed(1)}% above` },
  trendScore: { name: 'Long-term trend', reading: (s) => `${formatSignedPercent(s.priceVsSma200)} against its 200-day average` },
  volumeScore: { name: 'Volume against usual', reading: (s) => formatVolumeRatio(s.volumeRatio) },
};

function changeWords(delta: number): string {
  const step = Math.round(delta);
  if (step === 0) return 'no change since the last scan';
  return `${step > 0 ? 'up' : 'down'} ${Math.abs(step)} since the last scan`;
}

/** What names with this status went on to do over 20 trading days, from the labelled outcomes. */
function SetupsBefore({ status, record }: { status: SignalStatus; record: StatusRecord | null }) {
  const plural = STATUS_PLURAL[status];
  if (!record || record.kind === 'loading') return <p className="text-ink-3">Reading the track record.</p>;
  if (record.kind === 'error') return <p className="text-ink-3">Lyra could not read the track record.</p>;
  const month = record.groups.find((group) => group.signalStatus === status)?.horizons.find((row) => row.horizon === '20d');
  if (!record.measured || !month || month.n === 0) return <p className="text-ink-2">No {plural} have a 20-day result yet.</p>;
  if (month.n < MIN_SAMPLE_FOR_CONFIDENCE || month.winRatePct === null) {
    return (
      <>
        <p className="text-ink-2">Only {month.n} {plural} have a 20-day result so far.</p>
        <p className="text-ink-3">That is too few to judge.</p>
      </>
    );
  }
  return (
    <>
      <p className="text-ink">
        {Math.round(month.winRatePct)}% of {month.n} {plural} rose more than {WIN_THRESHOLD_PCT}% within 20 trading days.
      </p>
      <p className="text-ink-3">One stock can signal more than once, so the count overlaps.</p>
      {record.to ? <p className="text-ink-3">Signals to {dateWithAge(record.to)}.</p> : null}
    </>
  );
}

/**
 * A name opened on Today's scan: why it scored. The score and its status, the engine's five parts with
 * the reading behind each, how names with the same status did before, and Open. Every figure is the
 * engine's own; this only lays them out.
 */
export function WhyItScored({ signal, record }: { signal: SignalRow; record: StatusRecord | null }) {
  const parts = buildScoreBreakdown(signal.scoreBreakdown);
  return (
    <>
      <HeadlineFigure
        label="Score, out of 100"
        value={String(signal.score)}
        note={`${STATUS_WORD[signal.status]} · ${changeWords(signal.scoreDelta)}`}
      />
      <GroupLabel>What it scored on</GroupLabel>
      <ul className="space-y-[10px]">
        {parts.map((part) => (
          <li key={part.key}>
            <span className="flex items-baseline justify-between gap-2">
              <span className="min-w-0 break-words text-ink">{FACTOR[part.key].name}</span>
              <span className="shrink-0 font-mono text-xs tabular-nums text-ink-3">
                {part.value} of {part.max}
              </span>
            </span>
            <span aria-hidden className="mt-1 block h-1.5 overflow-hidden rounded-full bg-well">
              <span className="block h-full rounded-full bg-blue-focus" style={{ width: `${part.pct}%` }} />
            </span>
            <span className="mt-0.5 block text-xs text-ink-3">{FACTOR[part.key].reading(signal)}</span>
          </li>
        ))}
      </ul>
      <GroupLabel>Setups like this before</GroupLabel>
      <SetupsBefore status={signal.status} record={record} />
      <Link href="/track-record" prefetch={false} className="inline-flex min-h-11 items-center text-sub font-medium text-blue-info hover:underline">
        See the track record
      </Link>
      {/* Quiet: on this page Show in Filter and sort is the one gradient button. */}
      <Action quiet wide href={`/tickers/${signal.symbol}`}>
        Open {signal.symbol}
      </Action>
    </>
  );
}
