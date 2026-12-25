import type { ScoreBreakdown, SignalRow, SignalStatus } from '@/types/scanner';
import { isStoredRead } from '@/lib/bar-basis';
import { buildScoreBreakdown } from '@/lib/score-breakdown';
import { formatSignedPercent, formatVolumeRatio } from '@/lib/format';
import { locationBandWord, macdBandWord, rsiBandWord, volumeBandWord } from '@/lib/reading-words';
import { TrackRecordLink } from '@/components/track-record/TrackRecordLink';
import { ScoreBar } from '@/components/visual/SharedVisuals';
import { isKnown } from '@/lib/score-words';
import { dayLabel } from '@/lib/local-day';
import { ScoreLabel } from '@/components/track-record/ScoreLabel';

/**
 * Setup read - the decision panel that replaced the fabricated 7-bar "score history"
 * (which invented a lead-in and only pinned the final bar to truth). Every value here is
 * REAL: the five score factors are the server-computed breakdown, each annotated with the
 * live metric that drove it and the band Lyra's oversold-recovery strategy wants to see.
 * A trader reads this to know WHY the name scores what it does and which factors are missing.
 * Research only - a high score means beaten-down and turning up, never "breaking out".
 */

const VERDICT: Record<SignalStatus, { line: string }> = {
  strong_setup: { line: 'Valid oversold-recovery setup - the factors are aligned' },
  watchlist_setup: { line: 'Setup forming - not every factor has confirmed yet' },
  weakening: { line: 'Setup breaking down - momentum is rolling over' },
  overextended: { line: 'Past the reset zone - too extended for a fresh entry' },
  invalidated: { line: 'Setup invalidated - the thesis no longer holds' },
  no_signal: { line: 'No oversold-recovery setup on this name right now' },
};

/**
 * The trend word comes from BOTH the factor's share and the sign beside it: a high score with the price
 * below the average (the score also pays for the 20 sitting above the 50) is "holding near its average",
 * never "constructive" next to a negative figure.
 */
export function trendWord(pct: number, vsAverage: number): string {
  if (pct >= 66) return vsAverage < 0 ? 'holding near its average' : 'constructive trend';
  return pct >= 33 ? 'mixed trend' : 'weak trend';
}

/** The live metric + target band behind each factor, read straight off the signal. */
export function reading(signal: SignalRow, key: keyof ScoreBreakdown, pct = 100, solo = false): { metric: string; band: string } {
  const bars = isStoredRead(signal, solo) ? 'hourly bars' : signal.scoredOn === 'daily' && !signal.sample ? 'daily bars' : 'bars';
  switch (key) {
    case 'rsiScore':
      return { metric: `RSI ${signal.rsi.toFixed(1)}`, band: rsiBandWord(signal.rsi).text };
    case 'macdScore':
      return { metric: `hist ${signal.macdHistogram.toFixed(2)} · ${signal.macdState.toLowerCase()}`, band: macdBandWord(signal.macdHistogram, signal.macdState).text };
    case 'priceLocationScore':
      // A name too new for a 60-bar low has no figure, and says so with the same dash the trend line uses.
      return { metric: `${Number.isFinite(signal.distanceFromLow) ? `${signal.distanceFromLow.toFixed(1)}%` : '-'} above the low over 60 ${bars}`, band: locationBandWord(signal.distanceFromLow).text };
    case 'trendScore':
      return { metric: `${formatSignedPercent(signal.priceVsSma200)} vs the moving average of 200 ${bars}`, band: trendWord(pct, signal.priceVsSma200) };
    case 'volumeScore':
      return { metric: `${formatVolumeRatio(signal.volumeRatio)} volume`, band: volumeBandWord(signal.volumeRatio).text };
    default:
      return { metric: '', band: '' };
  }
}

export function SetupScorecard({ signal, solo = false }: { signal: SignalRow; solo?: boolean }) {
  const factors = buildScoreBreakdown(signal.scoreBreakdown);
  const verdict = VERDICT[signal.status];
  const inBand = factors.filter((f) => f.pct >= 66).length;

  return (
    <section className="terminal-panel flex flex-col gap-3 rounded-panel p-4">
      <div className="space-y-1">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-ink-3">Setup read · oversold-recovery</p>
        <p className="text-sm leading-snug text-ink-2">{verdict.line}</p>
        {/* "Valid" is the engine's word for the setup, not a result: the label says what the score has shown. */}
        <ScoreLabel />
        <p className="text-xs text-ink-3">{inBand} of {factors.length} factors in band</p>
      </div>
      <ScoreBar
        score={signal.score}
        parts={factors.map((factor) => {
          const observed = reading(signal, factor.key, factor.pct, solo);
          return { label: factor.label, value: factor.pct, points: `${factor.value}/${factor.max}`, metric: observed.metric, band: observed.band };
        })}
      />

      <p className="border-t border-line pt-2 text-xs leading-snug text-ink-dim">
        {isKnown(signal.score) ? `Five factors, scored server-side and summed to the ${signal.score}.` : 'No score yet, so no factor is summed.'} A high score means beaten-down and turning up,
        not breaking out. Research only, never advice.
      </p>
      {isKnown(signal.score) && !signal.sample ? (
        <p className="text-xs leading-snug text-ink-3" data-score-from>
          Worked out by Lyra from Yahoo Finance prices{signal.scoredDay ? ` to ${dayLabel(signal.scoredDay)}` : ''}
        </p>
      ) : null}
      <TrackRecordLink />
    </section>
  );
}
