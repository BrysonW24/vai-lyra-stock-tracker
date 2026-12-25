import { dayLabel } from '@/lib/local-day';
import type { SignalRow } from '@/types/scanner';
import { formatNumber, formatSignedNumber, relativeTime, toneClass, trendArrow } from '@/lib/format';
import { changeText, isKnown } from '@/lib/score-words';

/**
 * Since last scan - the honest replacement for the fabricated "momentum shift" histogram
 * (which drew six invented bars easing into one real value). This shows the ONLY time
 * comparison Lyra actually measures: the previous scan and the current one. Two real reads
 * per metric, nothing interpolated. Previous is derived as current - delta so it can never
 * disagree with the numbers shown elsewhere on the page.
 */

function DeltaRow({
  label,
  prev,
  now,
  delta,
  digits,
  words,
}: {
  label: string;
  prev: number;
  now: number;
  delta: number;
  digits: number;
  /** Said in place of the change when there is none to show ("first scan", "no score yet"). */
  words?: string;
}) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-cell border border-line bg-panel px-3 py-2">
      <span className="text-[12px] text-ink-2">{label}</span>
      <span className="flex items-center gap-2 font-mono text-[12px] tabular-nums">
        <span className="text-ink-3">{formatNumber(prev, digits)}</span>
        <span className="text-ink-dim">→</span>
        <span className="font-semibold text-ink-title">{formatNumber(now, digits)}</span>
        <span className={`w-16 text-right ${toneClass(words ? null : delta)}`}>
          {words ?? `${trendArrow(delta)} ${formatSignedNumber(delta, digits)}`}
        </span>
      </span>
    </div>
  );
}

/**
 * The two reads are daily bars in Solo and whenever the score was recomputed on daily bars
 * (`scoredOn: 'daily'`, the normal case on an account too). Only a row that kept the worker's stored
 * scan (the recompute failed) compares the previous hourly scan with the latest.
 */
export function isDailyRead(signal: SignalRow, solo: boolean): boolean {
  return solo || signal.scoredOn === 'daily';
}

/**
 * What a row's figures were read from, as one answer for every screen:
 *  - 'sample': the authored sample kept on display because no price could be read for the name
 *    (applyLiveSignals, base 'demo'). It never had a scan or a trading day behind it. Today this
 *    only happens with no database configured (Solo); the check comes first so it holds anywhere.
 *  - 'daily': read from daily prices - always in Solo, and the normal case on an account.
 *  - 'stored': the worker's stored hourly scan, kept on an account when the daily read failed.
 */
export type ReadBasis = 'daily' | 'stored' | 'sample';

export function readBasis(signal: SignalRow, solo: boolean): ReadBasis {
  if (signal.sample) return 'sample';
  return isDailyRead(signal, solo) ? 'daily' : 'stored';
}

/** What every screen says about a sample row in place of a change. */
export const SAMPLE_READ_NOTE = 'Sample figures - no price could be read for this name.';

/**
 * The words for "compared with what", for any sentence about a row's score, RSI or histogram
 * change: the previous trading day for a daily read, the last scan for a stored hourly scan. A
 * sample row compares nothing, so it gets no words (an empty string): the caller says
 * SAMPLE_READ_NOTE instead of describing a change.
 */
export function sinceRead(signal: SignalRow, solo: boolean): string {
  const basis = readBasis(signal, solo);
  if (basis === 'sample') return '';
  return basis === 'daily' ? 'since the previous trading day' : 'since the last scan';
}

export function ScanDeltaPanel({ signal, solo = false }: { signal: SignalRow; solo?: boolean }) {
  const daily = isDailyRead(signal, solo);
  return (
    <section className="terminal-panel flex flex-col gap-3 rounded-panel p-4">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-ink-3">{daily ? 'Since the previous day' : 'Since last scan'}</p>
        <p className="mt-1 text-xs leading-snug text-ink-2">
          {signal.sample
            ? SAMPLE_READ_NOTE
            : daily
              ? `Two daily reads - the previous trading day and ${signal.scoredDay ? `${dayLabel(signal.scoredDay)}'s close` : 'the latest'}, read ${relativeTime(signal.lastUpdated)}.`
              : `Two measured reads - the previous hourly scan and now, ${relativeTime(signal.lastUpdated)}.`}
        </p>
      </div>

      <div className="space-y-1.5">
        {/* A missing score or a first scan has no earlier figure: "-" and the words, never a made-up 0. */}
        <DeltaRow
          label="Score"
          prev={isKnown(signal.score) && isKnown(signal.scoreDelta) ? signal.score - signal.scoreDelta : Number.NaN}
          now={signal.score ?? Number.NaN}
          delta={signal.scoreDelta ?? 0}
          digits={0}
          {...(!isKnown(signal.score) || !isKnown(signal.scoreDelta) ? { words: changeText(signal.scoreDelta, signal.score) } : {})}
        />
        <DeltaRow label="RSI" prev={signal.rsi - signal.rsiDelta} now={signal.rsi} delta={signal.rsiDelta} digits={1} />
        <DeltaRow label="MACD histogram" prev={signal.macdHistogram - signal.histDelta} now={signal.macdHistogram} delta={signal.histDelta} digits={2} />
      </div>

      <p className="mt-auto border-t border-line pt-2 text-xs leading-snug text-ink-dim">
        Only these two {daily ? 'days' : 'scans'} are measured. Lyra shows no invented steps between them - if intraday history
        is not recorded, it is not drawn.
      </p>
    </section>
  );
}
