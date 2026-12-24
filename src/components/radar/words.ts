import { dayMove } from '@/lib/day-move';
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
export function rowMove(signal: SignalRow, mode: TickerPageMode): { text: string; tone: 'up' | 'down' | 'flat' } | null {
  if (!figuresShown(signal, mode)) return null;
  const toned = (pct: number) => ({ percent: formatSignedPercent(pct), tone: pct > 0 ? 'up' as const : pct < 0 ? 'down' as const : 'flat' as const });
  // An example's move is made up: it is shown only where examples are the whole list, and belongs to no day.
  if (signal.sample) {
    if (!Number.isFinite(signal.priceChange1d)) return { text: MOVE_NOT_READ, tone: 'flat' };
    const { percent, tone } = toned(signal.priceChange1d);
    return { text: percent, tone };
  }
  // The one rule every screen reads a day's move by (lib/day-move): a move that was not read is not known, never 0.
  const read = dayMove(signal.symbol, { signal });
  if (!read) return { text: MOVE_NOT_READ, tone: 'flat' };
  const { percent, tone } = toned(read.pct);
  // 'today', 'on Friday', or 'last session' where the row carries no date to name.
  const day = moveDayWords([read.day]);
  const short = day === 'today' ? 'today' : day.startsWith('on ') ? day.slice(3, 6) : '';
  return { text: short ? `${percent} ${short}` : percent, tone };
}
