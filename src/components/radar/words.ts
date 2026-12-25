import { dateWords } from '@/lib/date-words';
import { dayMove } from '@/lib/day-move';
import { formatSignedPercent } from '@/lib/format';
import { moveDayWords } from '@/lib/home-words';
import { dayLabel } from '@/lib/local-day';
import { figuresShown, type TickerPageMode } from '@/lib/ticker-screen';
import type { SignalRow } from '@/types/scanner';

/** "9:05am, 13 Dec" in the given zone. */
export function scannedWords(iso: string, timeZone: string): string {
  const at = dateWords(new Date(iso), timeZone);
  return at ? `${at.clock.replace(' ', '')}, ${at.day} ${at.month}` : '';
}

/**
 * What the count at the top is of. A daily score belongs to a close, however late its prices were read, so the
 * label names that close; when the names closed on different days no one day is claimed. A stored scan's rows
 * know only when they were scanned.
 */
export function scoredLabel(signals: readonly SignalRow[], readToday: boolean): string {
  const real = signals.filter((signal) => !signal.sample);
  if (!allDaily(real)) return readToday ? 'Scanned today' : 'Last scan';
  const days = new Set(real.map((signal) => signal.scoredDay));
  const [day] = [...days];
  return days.size === 1 && day ? `Scored at the ${dayLabel(day)} close` : "Scored at each name's last close";
}

/** Every real row was scored from daily closes and knows which one, so its time is when prices were read, not a scan's. */
export const allDaily = (signals: readonly SignalRow[]): boolean => {
  const real = signals.filter((signal) => !signal.sample);
  return real.length > 0 && real.every((signal) => signal.scoredOn === 'daily' && Boolean(signal.scoredDay));
};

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
