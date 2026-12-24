import { formatSignedPercent } from '@/lib/format';
import { moveDayWords } from '@/lib/home-words';
import { figuresShown, type TickerPageMode } from '@/lib/ticker-screen';
import type { SignalRow } from '@/types/scanner';

/** "9:05am, 13 Dec" in the given zone. */
export function scannedWords(iso: string, timeZone: string): string {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return '';
  const parts = new Intl.DateTimeFormat('en-AU', { hour: 'numeric', minute: '2-digit', hour12: true, day: 'numeric', month: 'short', timeZone }).formatToParts(at);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((piece) => piece.type === type)?.value ?? '';
  return `${part('hour')}:${part('minute')}${part('dayPeriod').toLowerCase()}, ${part('day')} ${part('month')}`;
}

/** A day's move that was not read. Never drawn as +0.0%: a missing figure is not a flat day. */
export const MOVE_NOT_READ = 'Move not read';

/**
 * The second figure of a row on Today's scan: the day's move and its day, short enough to sit under the
 * price on a 320px phone ("+1.2% today" while the session is open, "-0.4% Fri" once it has closed). The
 * day is read from the row's own session, never from the clock. An example's move carries no day, and a
 * row whose figures are not shown (an example beside real rows) has no move at all: null.
 */
export function rowMove(
  signal: Pick<SignalRow, 'symbol' | 'priceChange1d' | 'dayChangeUnread' | 'sample' | 'priceDay' | 'priceFinal' | 'lastUpdated'>,
  mode: TickerPageMode,
): { text: string; tone: 'up' | 'down' | 'flat' } | null {
  if (!figuresShown(signal, mode)) return null;
  const move = signal.priceChange1d;
  // `dayChangeUnread` marks a placeholder 0 on a stored row (scanner.ts), which is not a flat day.
  if (signal.dayChangeUnread || typeof move !== 'number' || !Number.isFinite(move) || move <= -100) return { text: MOVE_NOT_READ, tone: 'flat' };
  const tone = move > 0 ? 'up' : move < 0 ? 'down' : 'flat';
  const percent = formatSignedPercent(move);
  if (signal.sample) return { text: percent, tone };
  // 'today', 'on Friday', or 'last session' where the row carries no date to name.
  const day = moveDayWords([signal]);
  const short = day === 'today' ? 'today' : day.startsWith('on ') ? day.slice(3, 6) : '';
  return { text: short ? `${percent} ${short}` : percent, tone };
}
