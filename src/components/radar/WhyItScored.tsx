'use client';

import Link from 'next/link';
import { Action, ListCard, PlainRow, SourceLine } from '@/components/ScreenKit';
import { FactorCard, ScoreHead, type Factor } from '@/components/ScreenKitCards';
import { OpeningRow, PageHeader } from '@/components/ScreenKitForms';
import { DataLabel } from '@/components/phone/DataLabel';
import { scannedWords } from '@/components/radar/words';
import { formatNumber } from '@/lib/format';
import { DEFAULT_DAY_ZONE, dayLabel } from '@/lib/local-day';
import { NEAR_LOW_PCT, RSI_BAND } from '@/lib/reading-words';
import { buildScoreBreakdown } from '@/lib/score-breakdown';
import { MIN_SAMPLE_FOR_CONFIDENCE, WIN_THRESHOLD_PCT, dateWithAge, roseCount, type TrackRecordGroup } from '@/lib/track-record';
import type { ScoreBreakdown, SignalRow, SignalStatus } from '@/types/scanner';
import { FIRST_SCAN, isKnown, NO_CHANGE, STATUS_WORD } from '@/lib/score-words';
import { readBasis, sinceRead } from '@/components/tickers/ScanDeltaPanel';
import { ScoreLabel } from '@/components/track-record/ScoreLabel';

/** The track record as the opened name needs it: read once, on the first name opened. */
export type StatusRecord =
  | { kind: 'loading' }
  | { kind: 'error' }
  | { kind: 'ready'; measured: boolean; groups: TrackRecordGroup[]; to: string | null };

/** The same status in a sentence: "strong setups", "forming setups". */
const STATUS_PLURAL: Record<SignalStatus, string> = {
  strong_setup: 'strong setups',
  watchlist_setup: 'forming setups',
  weakening: 'weakening setups',
  overextended: 'overextended names',
  invalidated: 'invalidated setups',
  no_signal: 'names with no setup',
};

const NOT_MEASURED = 'Not measured';

/**
 * The engine's five score parts in the render's order. A name says what is so only where it is, by the
 * same tests as the list's own filters: "Selling has eased" is an RSI in the 35-50 band and nothing
 * else. Null is a reading the engine does not have.
 */
const FACTORS: Array<{ key: keyof ScoreBreakdown; name: (signal: SignalRow) => string; reading: (signal: SignalRow) => string | null }> = [
  {
    key: 'rsiScore',
    name: ({ rsi }) => (rsi >= RSI_BAND.low && rsi <= RSI_BAND.high ? 'Selling has eased' : 'Selling pressure'),
    reading: ({ rsi }) => (isKnown(rsi) ? `RSI ${formatNumber(rsi, 0)}` : null),
  },
  {
    key: 'macdScore',
    name: ({ histDelta }) => (histDelta > 0 ? 'Momentum turning up' : 'Momentum'),
    reading: ({ histDelta }) => (isKnown(histDelta) ? `MACD ${histDelta > 0 ? 'rising' : histDelta < 0 ? 'falling' : 'flat'}` : null),
  },
  {
    key: 'priceLocationScore',
    name: ({ distanceFromLow }) => (distanceFromLow <= NEAR_LOW_PCT ? 'Near its 60-day low' : 'Against its 60-day low'),
    reading: ({ distanceFromLow }) => (isKnown(distanceFromLow) ? `${formatNumber(distanceFromLow, distanceFromLow < 1 ? 1 : 0)}% above` : null),
  },
  { key: 'volumeScore', name: () => 'Volume against usual', reading: ({ volumeRatio }) => (isKnown(volumeRatio) ? `${formatNumber(volumeRatio, 1)} times` : null) },
  { key: 'trendScore', name: () => 'Long-term trend', reading: ({ priceVsSma200 }) => (isKnown(priceVsSma200) ? `${priceVsSma200 >= 0 ? 'Above' : 'Below'} 200-day` : null) },
];

/** Each part's own points out of its maximum, as its bar. */
function factorsOf(signal: SignalRow): Factor[] {
  const parts = buildScoreBreakdown(signal.scoreBreakdown);
  return FACTORS.map(({ key, name, reading }) => {
    const words = reading(signal);
    const part = parts.find((entry) => entry.key === key);
    return { name: name(signal), reading: words ?? NOT_MEASURED, share: words === null || !part || part.value === null ? null : part.pct / 100 };
  });
}

/**
 * The score's change against what it was read against: the previous trading day for a daily read
 * (always on Solo, which has no scan), the last scan for a stored hourly scan. A sample row compares
 * nothing, so it gets no change words: the example label above says its figures are made up.
 */
function changeWords(signal: SignalRow, solo: boolean): string | null {
  const since = sinceRead(signal, solo);
  if (!since) return null;
  if (!isKnown(signal.scoreDelta)) return FIRST_SCAN;
  const step = Math.round(signal.scoreDelta);
  if (step === 0) return `${NO_CHANGE} ${since}`;
  return `${step > 0 ? 'up' : 'down'} ${Math.abs(step)} ${since}`;
}

/**
 * True when the five parts add up to the score, capped at 100 as the engine caps it. Anything else
 * (a part missing, or parts from another read than the score) is not drawn as the score's breakdown.
 */
export function partsAddUp(signal: SignalRow): boolean {
  if (!isKnown(signal.score)) return false;
  const parts = buildScoreBreakdown(signal.scoreBreakdown);
  if (parts.some((part) => part.value === null)) return false;
  const sum = parts.reduce((total, part) => total + (part.value ?? 0), 0);
  return Math.abs(Math.min(100, sum) - signal.score) <= 0.5;
}

/** The score this one is measured against, where the engine kept the change. A sample row compares nothing. */
function ScoreBefore({ signal, solo }: { signal: SignalRow; solo: boolean }) {
  const basis = readBasis(signal, solo);
  if (basis === 'sample' || !isKnown(signal.score) || !isKnown(signal.scoreDelta)) return null;
  // The render's "Last scan" where the score before was a scan's; a daily score is measured against a close, and says so.
  return <PlainRow tall name={basis === 'daily' ? 'The trading day before' : 'Last scan'} value={String(Math.round(signal.score) - Math.round(signal.scoreDelta))} />;
}

/** What names with this status went on to do over 20 trading days, from the labelled outcomes, and what that counts on a tap. */
function HowItHasDone({ signal, record, solo, example }: { signal: SignalRow; record: StatusRecord | null; solo: boolean; example: boolean }) {
  const plural = STATUS_PLURAL[signal.status];
  const isSetup = plural.endsWith('setups');
  const month = record?.kind === 'ready' && record.measured ? record.groups.find((group) => group.signalStatus === signal.status)?.horizons.find((row) => row.horizon === '20d') : undefined;
  // Solo keeps no outcomes, and a real rate never sits beside made-up scores.
  const counted = !solo && !example && month && month.n > 0 ? month : null;
  const count = counted ? formatNumber(counted.n, 0) : '';
  const rate = !counted || counted.n < MIN_SAMPLE_FOR_CONFIDENCE || counted.winRatePct === null ? null : Math.round(counted.winRatePct);
  // The day the record is measured to. A figure with no day to it is not shown.
  const to = record?.kind === 'ready' ? record.to : null;
  const said = (): { second: string; value?: string } => {
    if (solo) return { second: 'Solo keeps no results.' };
    if (example) return { second: 'Past results are not shown beside example scores.' };
    if (!record || record.kind === 'loading') return { second: 'Reading the track record.' };
    if (record.kind === 'error') return { second: 'Lyra could not read the track record.', value: 'Data unavailable' };
    if (!counted) return { second: `No ${plural} have a 20-day result yet.` };
    if (!to) return { second: 'Lyra could not read the day the track record is measured to.', value: 'Data unavailable' };
    // The render's own words. How many results stand behind the rate is one tap deeper, under How this is counted.
    // Under the minimum the count itself is said, "4 of 6 rose": a rate made of a handful would read as a result.
    return { second: 'Over 20 days · Track Record', value: rate === null ? `${formatNumber(roseCount(counted) ?? 0, 0)} of ${count} rose` : `${rate} of 100 rose` };
  };
  return (
    <ListCard title={isSetup ? 'How this setup has done' : 'How names like this have done'}>
      <PlainRow tall name={isSetup ? 'Setups like this before' : 'Names like this before'} {...said()} />
      {/* The day the figure is measured to, on the view with it. */}
      {counted && to ? <PlainRow tall name={`Signals to ${dateWithAge(to)}`} /> : null}
      {/* A rise rate is not a pass: the label says which it is. */}
      <li>
        <ScoreLabel />
      </li>
      <ScoreBefore signal={signal} solo={solo} />
      {counted && to ? (
        <OpeningRow name="How this is counted">
          <div className="space-y-[8px]">
            {rate === null ? (
              <p>
                {formatNumber(roseCount(counted) ?? 0, 0)} of the {count} with a 20-day result rose more than {WIN_THRESHOLD_PCT}%.
              </p>
            ) : (
              <>
                <p>
                  {rate}% of {count} {plural} rose more than {WIN_THRESHOLD_PCT}% within 20 trading days.
                </p>
                <p>A stock counts once in four weeks.</p>
              </>
            )}
            <p>These results are for scores from hourly prices.</p>
            {signal.scoredOn === 'daily' ? <p>The score above is from daily prices.</p> : null}
            <p>Past results for {isSetup ? 'setups' : 'names'} like this, not a forecast for {signal.symbol}.</p>
            <Link href="/track-record" prefetch={false} className="inline-flex min-h-11 items-center font-medium text-blue-info hover:underline">
              See the Track Record
            </Link>
          </div>
        </OpeningRow>
      ) : null}
    </ListCard>
  );
}

/**
 * When the score was read, and the price feed where there can only have been one. A daily score is made in the app
 * from Yahoo Finance's chart and nothing else; it belongs to a close, and prices may have been read long after it.
 * A row kept from the stored scan names no feed: which feed that scan read is a setting the row does not carry.
 */
function readWords(signal: SignalRow, zone: string): string {
  const read = scannedWords(signal.lastUpdated, zone);
  if (signal.scoredOn !== 'daily') return `Scanned ${read}`;
  return signal.scoredDay ? `Scored at the ${dayLabel(signal.scoredDay)} close, Yahoo Finance prices read ${read}` : `Prices from Yahoo Finance, read ${read}`;
}

/**
 * A name opened on Today's scan (explore-radar.html, "A name opened: why it scored"): the score and its
 * status over the engine's five parts, how names with the same status did before, and Open. Every figure
 * is the engine's own; this only lays them out.
 */
export function WhyItScored({
  signal,
  group,
  record,
  solo = false,
  example = false,
  zone = DEFAULT_DAY_ZONE,
  onRetry = () => {},
  onBack = () => {},
}: {
  signal: SignalRow;
  /** The name's group from the scan list; without one the company stands alone. */
  group?: string;
  record: StatusRecord | null;
  /** No account: Lyra keeps no outcomes here. */
  solo?: boolean;
  /** A built-in example row: its figures are made up. */
  example?: boolean;
  /** The reader's own time zone. */
  zone?: string;
  /** Read the track record again after a failed read. */
  onRetry?: () => void;
  onBack?: () => void;
}) {
  const line = [STATUS_WORD[signal.status], changeWords(signal, solo)].filter(Boolean).join(' · ');
  const scored = isKnown(signal.score);
  return (
    <>
      <PageHeader title={signal.symbol} sub={[signal.companyName, group].filter(Boolean).join(' · ')} onBack={onBack} />
      {example ? <DataLabel kind="example" phrase="Made-up figures, not today's scan." /> : null}
      {scored && partsAddUp(signal) ? (
        <FactorCard label="Why it scored" head={{ value: Math.round(signal.score!), line }} factors={factorsOf(signal)} />
      ) : (
        <section aria-label="Why it scored" className="terminal-panel space-y-[12px] rounded-panel p-[16px]">
          <ScoreHead value={scored ? Math.round(signal.score!) : '-'} line={scored ? line : 'No score yet'} />
          {scored ? <p className="text-sub text-ink-3">The breakdown of this score is not available.</p> : null}
        </section>
      )}
      <HowItHasDone signal={signal} record={record} solo={solo} example={example} />
      {!solo && !example && record?.kind === 'error' ? (
        <Action quiet wide onClick={onRetry}>
          Try again
        </Action>
      ) : null}
      <Action wide href={`/tickers/${signal.symbol}`}>
        Open {signal.symbol}
      </Action>
      <SourceLine words={example ? undefined : readWords(signal, zone)} />
    </>
  );
}
