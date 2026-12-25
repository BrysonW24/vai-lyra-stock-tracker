/**
 * The day, or days, the Tech pulse's five sessions end on, in words a message can print.
 *
 * "23 of 30 tech names and gauges are down over five sessions" names no day. The pulse counts names from
 * every region, each on its own exchange's latest session: those can be different days, and some may still be
 * trading. These words say so, from the sessions of the names counted and nothing else. With no session that
 * can be read there are no words, and the caller keeps "five sessions" with no day: a day is never made up.
 */
import type { InstrumentMove, WorldSnapshot } from '@/lib/world/compute';

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

/** The names the pulse counts (compute.ts `techPulse` over the board): technology, on the board, with a five-session move. */
export function pulseMoves(snapshot: Pick<WorldSnapshot, 'moves'>): InstrumentMove[] {
  return snapshot.moves.filter((move) => move.tech && !move.themeOnly && move.change5d !== null);
}

/** The sessions those names stand on, oldest first, each once. */
export function pulseDays(moves: readonly InstrumentMove[]): string[] {
  return [...new Set(moves.map((move) => move.session).filter((session) => DAY_RE.test(session)))].sort();
}

/**
 * "the five sessions to Thu 24 Dec close", or with markets on different days "the five sessions to each market's
 * last close (Wed 23 Dec to Thu 24 Dec)", with a word when some or all are still trading. Null when no counted
 * name has a session that can be read. `label` turns a session into the message's own way of writing a day.
 */
export function fiveSessionsTo(moves: readonly InstrumentMove[], label: (session: string) => string): string | null {
  const days = pulseDays(moves);
  const first = days[0];
  const last = days.at(-1);
  if (!first || !last) return null;
  const dated = moves.filter((move) => DAY_RE.test(move.session));
  const trading = dated.filter((move) => move.trading).length;
  const still = trading === 0 ? '' : trading === dated.length ? ', still trading' : ', some still trading';
  if (first === last) return `the five sessions to ${label(first)}${trading ? still : ' close'}`;
  return `the five sessions to each market's ${trading ? 'latest day' : 'last close'} (${label(first)} to ${label(last)})${still}`;
}
