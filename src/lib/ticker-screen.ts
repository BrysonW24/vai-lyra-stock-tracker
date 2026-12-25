import { isStoredRead } from '@/lib/bar-basis';
import { dateWords } from '@/lib/date-words';
import { moveDayWords } from '@/lib/home-words';
import { formatSharePrice, formatSignedPercent, relativeTime } from '@/lib/format';
import { dayInWords, localDayIso } from '@/lib/local-day';
import { listingOf, priceAsOf, sourceTimeWords } from '@/lib/price-as-of';
import { STRONG_SCORE } from '@/lib/score-bands';
import { tradeCurrency } from '@/lib/symbols';
import type { SignalRow, SignalStatus, TrendState } from '@/types/scanner';
import { isKnown } from '@/lib/score-words';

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
  return figuresShown(signal, mode) ? formatSharePrice(signal.close, tradeCurrency(signal.symbol)) : '-';
}

/**
 * "+US$2.16 (+1.2%) today" while the session is open, "+US$2.16 (+1.2%) on Friday" once it has closed. The dollar figure is the same move as the percent, taken back to the
 * previous close (close / (1 + move)), so the two can never disagree.
 */
export function dayChangeLine(signal: Pick<SignalRow, 'symbol' | 'close' | 'priceChange1d' | 'sample' | 'priceDay' | 'priceFinal' | 'lastUpdated'>, mode: TickerPageMode): { text: string; tone: Tone } {
  const pct = signal.priceChange1d;
  if (!figuresShown(signal, mode) || !Number.isFinite(pct) || !Number.isFinite(signal.close) || pct <= -100) return { text: '-', tone: 'flat' };
  const move = signal.close - signal.close / (1 + pct / 100);
  const money = formatSharePrice(Math.abs(move), tradeCurrency(signal.symbol));
  return { text: `${move < 0 ? '-' : '+'}${money} (${formatSignedPercent(pct)}) ${moveDayWords([{ ...signal, sample: false }])}`, tone: pct > 0 ? 'up' : pct < 0 ? 'down' : 'flat' };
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

/** What the page's source line says about the price's time: when it was read, or the scan's own bar. */
export interface PriceTime {
  /** When Lyra read the price, on a daily read. Null when that is not kept. */
  readAt: string | null;
  /** "Fri close" or "15:42 New York", for a stored scan: it keeps its bar's time, which is not when anything was read. */
  at?: string;
  /** The close the score counts to, "Thu 24 Dec". Left out with no score, or no day kept for it. */
  scored?: string;
}

export function priceTime(signal: Pick<SignalRow, 'symbol' | 'sample' | 'score' | 'scoredOn' | 'scoredDay' | 'lastUpdated'>, mode: TickerPageMode, now: Date = new Date()): PriceTime {
  if (signal.sample === true) return { readAt: null };
  // Solo reads daily closes only.
  if (mode === 'solo' || signal.scoredOn === 'daily') return { readAt: signal.lastUpdated, ...(isKnown(signal.score) && signal.scoredDay ? { scored: dayInWords(signal.scoredDay) } : {}) };
  return { readAt: null, at: sourceTimeWords({ stamp: signal.lastUpdated, symbol: signal.symbol }, now) ?? undefined };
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

/**
 * The price card when the live read failed and an account is shown the worker's last stored price (ticker-v3.html,
 * frame 6): the day that price is from, on its own exchange's calendar, and the amber notice's words. The stored
 * day's move is not shown, because it was never today's. Null when the price was read, on Solo and on the demo.
 */
export function unreadPrice(
  signal: Pick<SignalRow, 'symbol' | 'sample' | 'scoredOn' | 'lastUpdated'>,
  mode: TickerPageMode,
): { note?: string; headline: string; lines: string[] } | null {
  if (mode !== 'supabase' || !isStoredRead(signal)) return null;
  const at = new Date(signal.lastUpdated);
  return {
    ...(Number.isFinite(at.getTime()) ? { note: `At the last price Lyra read, ${dayInWords(localDayIso(at, listingOf(signal.symbol).zone))}` } : {}),
    headline: 'The price could not be read just now',
    lines: ["So today's move is not shown.", 'The rest of the page is as Lyra last read it.'],
  };
}

/** The score as the card shows it: the engine's whole number, or "-". */
export function scoreText(signal: Pick<SignalRow, 'score' | 'sample'>, mode: TickerPageMode): string {
  return figuresShown(signal, mode) && isKnown(signal.score) ? String(Math.round(signal.score)) : '-';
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
  const at = iso ? dateWords(new Date(iso), zone) : null;
  if (!at) return null;
  const time = at.clock.replace(' ', '');
  const today = dateWords(now, zone);
  if (today && at.day === today.day && at.month === today.month && at.year === today.year) return time;
  return `${at.day} ${at.month}, ${time}`;
}

/* ---------------------------------------------------------------------------
 * "What moves the score" and the read under the score (ticker.html). Words for the engine's own states
 * and figures: nothing is worked out here, no threshold is chosen here. A state the words do not know
 * shows as the engine wrote it, and a missing figure is left out, never guessed.
 * ------------------------------------------------------------------------- */

/** The engine's MACD state in one word. The worker writes snake_case; the live daily read writes a phrase. */
const MACD_WORD: Record<string, string> = {
  bearish_but_improving: 'Improving',
  'Below signal, improving': 'Improving',
  bullish_cross: 'Turned up',
  bearish_cross: 'Turned down',
  weakening: 'Weakening',
  'Below signal, weakening': 'Weakening',
  'Above signal, rising': 'Rising',
  'Above signal, fading': 'Fading',
  neutral: 'Flat',
  // The demo data's words (demo-data.ts), mapped to the same words as the engine's states.
  Recovering: 'Improving',
  Weakening: 'Weakening',
  Flat: 'Flat',
};

/** What data.ts writes when a name has no MACD state: shown as missing, never as a word. */
const NO_MACD = new Set(['', 'Tracked', 'Not scanned']);

/** The same state as one sentence of the read. Flat says nothing. */
const MACD_SENTENCE: Record<string, string> = {
  bearish_but_improving: 'Momentum is improving but has not confirmed.',
  'Below signal, improving': 'Momentum is improving but has not confirmed.',
  bullish_cross: 'Momentum has just turned up.',
  bearish_cross: 'Momentum has just turned down.',
  weakening: 'Momentum is fading.',
  'Below signal, weakening': 'Momentum is weak and still falling.',
  'Above signal, rising': 'Momentum is positive and rising.',
  'Above signal, fading': 'Momentum is positive but fading.',
  Recovering: 'Momentum is improving but has not confirmed.',
  Weakening: 'Momentum is fading.',
};

/** The same read under a row already named Momentum: "Improving but has not confirmed", "Just turned up". */
export function momentumWords(macdState: string | null | undefined): string | undefined {
  const words = macdState ? MACD_SENTENCE[macdState]?.replace(/^Momentum (is|has) /, '').replace(/\.$/, '') : undefined;
  return words && words.charAt(0).toUpperCase() + words.slice(1);
}

/** The score's band as the read's first sentence, the same bands as the score tag. */
const BAND_SENTENCE: Record<SignalStatus, string> = {
  strong_setup: 'Beaten down and turning up.',
  watchlist_setup: 'Beaten down and starting to turn.',
  no_signal: 'No setup here right now.',
  weakening: 'The setup is weakening.',
  invalidated: 'The earlier setup no longer holds.',
  overextended: 'The price has already run.',
};

/** The MACD state in one word, or a dash when there is none. */
export function macdWord(state: string | null | undefined): string {
  if (!state || NO_MACD.has(state.trim())) return '-';
  return MACD_WORD[state] ?? state;
}

type ScoreInputs = Pick<SignalRow, 'status' | 'macdState' | 'distanceFromLow' | 'rsi' | 'priceVsSma200' | 'scoredOn' | 'sample' | 'trendState'> & {
  explanation?: Pick<SignalRow['explanation'], 'plainRead'>;
};

/** "60-day" on daily bars; a stored hourly scan counts bars, so it says so (as the figures behind the score do). */
function lowSpan(signal: ScoreInputs, solo: boolean): string {
  return isStoredRead(signal, solo) ? '60-bar' : '60-day';
}

/**
 * Up to three sentences: the band, momentum, and where the price sits against its low. The engine's own read
 * (plain_read.py, engine-read.ts) where the row carries one; a row written before the engines wrote it (or a demo
 * row) gets the same sentences from the states it holds.
 */
export function scoreRead(signal: ScoreInputs, solo = false): string[] {
  const engine = signal.explanation?.plainRead;
  if (engine && engine.length > 0) return engine.slice(0, 3);
  const out = [BAND_SENTENCE[signal.status]];
  const momentum = signal.macdState ? MACD_SENTENCE[signal.macdState] : undefined;
  if (momentum) out.push(momentum);
  if (Number.isFinite(signal.distanceFromLow)) {
    const pct = `${Math.abs(Math.round(signal.distanceFromLow))}%`;
    out.push(signal.distanceFromLow >= 0 ? `It sits ${pct} above its ${lowSpan(signal, solo)} low.` : `It sits ${pct} below its ${lowSpan(signal, solo)} low.`);
  }
  return out.filter(Boolean);
}

/** The engine's trend state (derived_features.trend_state) as one word, in the render's style
 * (Lyra-comms ruling, 20 Dec 2026), with its tone. */
const TREND_WORD: Record<TrendState, { word: string; tone: 'up' | 'down' | 'flat' }> = {
  short_term_recovery: { word: 'Recovering', tone: 'up' },
  above_long_trend: { word: 'Strong', tone: 'up' },
  near_long_trend: { word: 'Near average', tone: 'flat' },
  below_long_trend: { word: 'Weak', tone: 'down' },
  broken_trend: { word: 'Very weak', tone: 'down' },
};

export interface ScoreDriver {
  name: string;
  value: string;
  tone: 'up' | 'down' | 'flat';
}

/** The four rows of "What moves the score", each the engine's own figure or state. */
export function scoreDrivers(signal: ScoreInputs, solo = false): ScoreDriver[] {
  const tone = (n: number): ScoreDriver['tone'] => (!Number.isFinite(n) || n === 0 ? 'flat' : n > 0 ? 'up' : 'down');
  const average = isStoredRead(signal, solo) ? '200-bar average' : '200-day average';
  return [
    { name: 'RSI', value: Number.isFinite(signal.rsi) ? String(Math.round(signal.rsi)) : '-', tone: 'flat' },
    { name: 'MACD', value: macdWord(signal.macdState), tone: 'flat' },
    { name: `Against its ${lowSpan(signal, solo)} low`, value: formatSignedPercent(signal.distanceFromLow), tone: tone(signal.distanceFromLow) },
    trendDriver(signal, average, tone(signal.priceVsSma200)),
  ];
}

/**
 * The Trend row: the engine's trend state where the row carries one. With no 200 average measured the row is "-"
 * (the engine calls that "broken_trend", but nothing was measured). A row with no state says which side of its
 * 200 average it sits, as before.
 */
function trendDriver(signal: ScoreInputs, average: string, sideTone: ScoreDriver['tone']): ScoreDriver {
  if (!Number.isFinite(signal.priceVsSma200)) return { name: 'Trend', value: '-', tone: 'flat' };
  const state = signal.trendState ? TREND_WORD[signal.trendState] : undefined;
  if (state) return { name: 'Trend', value: state.word, tone: state.tone };
  return { name: 'Trend', value: `${signal.priceVsSma200 >= 0 ? 'Above' : 'Below'} its ${average}`, tone: sideTone };
}
