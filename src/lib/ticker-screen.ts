import { isStoredRead } from '@/lib/bar-basis';
import { formatCurrency, formatSignedPercent, relativeTime } from '@/lib/format';
import { dayInWords } from '@/lib/local-day';
import { priceAsOf } from '@/lib/price-as-of';
import { STRONG_SCORE } from '@/lib/score-bands';
import { currencyForSymbol } from '@/lib/symbols';
import type { SignalRow, SignalStatus } from '@/types/scanner';

/**
 * The words and figures of the ticker page as its render draws them (mockups/ticker.html, approved
 * 13 Dec 2026): the price card, the score card, the notice and the source line. Formatting only:
 * every figure and every state is the engine's, and nothing here decides a score or a status.
 */

export type TickerPageMode = 'demo' | 'solo' | 'supabase';

type Tone = 'up' | 'down' | 'flat';

/**
 * Whether the row's figures can be shown. A row marked sample is the built-in example standing in
 * because the live read failed; only the demo tour may show it. Anywhere else its figures are
 * missing, and a missing figure is "-", never an example.
 */
export function figuresShown(signal: Pick<SignalRow, 'sample'>, mode: TickerPageMode): boolean {
  return signal.sample !== true || mode === 'demo';
}

/** The price, in the name's own currency, or "-". */
export function priceText(signal: Pick<SignalRow, 'symbol' | 'close' | 'sample'>, mode: TickerPageMode): string {
  return figuresShown(signal, mode) ? formatCurrency(signal.close, currencyForSymbol(signal.symbol)) : '-';
}

/**
 * "+$2.16 (+1.2%) today". The dollar figure is the same move as the percent, taken back to the
 * previous close (close / (1 + move)), so the two can never disagree.
 */
export function dayChangeLine(signal: Pick<SignalRow, 'symbol' | 'close' | 'priceChange1d' | 'sample'>, mode: TickerPageMode): { text: string; tone: Tone } {
  const pct = signal.priceChange1d;
  if (!figuresShown(signal, mode) || !Number.isFinite(pct) || !Number.isFinite(signal.close) || pct <= -100) return { text: '-', tone: 'flat' };
  const move = signal.close - signal.close / (1 + pct / 100);
  const money = formatCurrency(Math.abs(move), currencyForSymbol(signal.symbol));
  return { text: `${move < 0 ? '-' : '+'}${money} (${formatSignedPercent(pct)}) today`, tone: pct > 0 ? 'up' : pct < 0 ? 'down' : 'flat' };
}

/**
 * The small line under the price: "At the close, Fri 11 Dec", or "Session open, Mon 14 Dec" while the
 * exchange is trading. A stored scan names its own bar time. With no day known there is no line,
 * rather than a guessed day.
 */
export function priceNote(
  signal: Pick<SignalRow, 'symbol' | 'sample' | 'scoredOn' | 'priceDay' | 'scoredDay' | 'priceFinal' | 'lastUpdated'>,
  mode: TickerPageMode,
  now: Date = new Date(),
): string | null {
  if (!figuresShown(signal, mode) || signal.sample === true) return null;
  // Solo reads daily closes only; an account row recomputed on daily bars says so (ScanDeltaPanel's isDailyRead).
  if (mode === 'solo' || signal.scoredOn === 'daily') {
    const day = signal.priceDay ?? signal.scoredDay;
    if (!day) return null;
    return `${signal.priceFinal === false ? 'Session open' : 'At the close'}, ${dayInWords(day)}`;
  }
  const asOf = priceAsOf(signal.lastUpdated, signal.symbol, now);
  if (!asOf) return null;
  return asOf.label.startsWith('close, ') ? `At the ${asOf.label}` : `At ${asOf.label}`;
}

/**
 * The red notice above the price card, or none. The live read failed: an account shows the
 * worker's last stored scan, and says when it was; Solo keeps no earlier read, so it shows no
 * figure. A daily read whose session is more than a weekday old is out of date.
 */
export function readNotice(
  signal: Pick<SignalRow, 'symbol' | 'sample' | 'scoredOn' | 'priceDay' | 'scoredDay' | 'lastUpdated'>,
  mode: TickerPageMode,
  now: Date = new Date(),
): { headline: string; facts?: string[] } | null {
  if (mode === 'demo') return null;
  if (signal.sample === true) return { headline: 'Prices did not load just now.' };
  if (isStoredRead(signal, mode === 'solo')) return { headline: 'Prices did not load just now.', facts: [`Last scan ${relativeTime(signal.lastUpdated)}`] };
  const day = signal.priceDay ?? signal.scoredDay;
  // The render: stale data gets the red notice "with the last good read as its small line".
  if (day && priceAsOf(`${day}T12:00:00Z`, signal.symbol, now)?.stale) return { headline: 'These prices are out of date.', facts: [`Last close ${dayInWords(day)}`] };
  return null;
}

/** The score as the card shows it: the engine's whole number, or "-". */
export function scoreText(signal: Pick<SignalRow, 'score' | 'sample'>, mode: TickerPageMode): string {
  return figuresShown(signal, mode) && Number.isFinite(signal.score) ? String(Math.round(signal.score)) : '-';
}

/** The tag beside the score: the band the engine already decided. Below the watch band there is none. */
export const SCORE_TAG: Partial<Record<SignalStatus, { word: 'Strong' | 'Watch'; kind: 'good' | 'caution' }>> = {
  strong_setup: { word: 'Strong', kind: 'good' },
  watchlist_setup: { word: 'Watch', kind: 'caution' },
};

/** The one line under the score that places it on its scale. */
export const STRONG_LINE = `Strong setups start at ${STRONG_SCORE}`;

/**
 * When the prices were read, for the source line: "9:41pm" in the given zone, with the day
 * ("11 Dec, 9:41pm") when that is not the zone's today. Spaces are taken out, so a server and a
 * browser with different date libraries print the same text.
 */
export function readClock(iso: string | null | undefined, zone: string, now: Date = new Date()): string | null {
  const at = iso ? new Date(iso) : null;
  if (!at || !Number.isFinite(at.getTime())) return null;
  const time = new Intl.DateTimeFormat('en-AU', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: zone }).format(at).replace(/\s/g, '').toLowerCase();
  const day = (moment: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(moment);
  if (day(at) === day(now)) return time;
  const date = new Intl.DateTimeFormat('en-AU', { day: 'numeric', month: 'short', timeZone: zone }).format(at).replace(/\s+/g, ' ').trim();
  return `${date}, ${time}`;
}
