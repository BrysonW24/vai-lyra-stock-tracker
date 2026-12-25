import type { SignalRow } from '@/types/scanner';
import { isStoredRead } from '@/lib/bar-basis';
import { NEAR_LOW_PCT } from '@/lib/reading-words';
import { byScoreDesc, isKnown } from '@/lib/score-words';
import { isStrongSetup } from '@/lib/strong-setups';

/**
 * Which names are ones to watch, and why, in the words home-v3.html draws under a row. The founder, 24 Dec
 * 2026: "I really want to see the list of stocks that are ones to watch, then have the reasons why".
 *
 * Each reason is a fact the scan row already holds, put into words. Nothing is scored or decided here: the
 * engine's status still says which names are strong setups, and its score still orders them. One place, so
 * Home and the stock page say the same words.
 *
 * From Lyra's own prices only. The government contract and the insider purchase the drawing puts first are read by
 * name for the rows Home lists (components/simple/read-watch-reasons.ts), and add to these.
 */

/**
 * One reason, said twice. `short` is the chip. `long` names the span and the number the chip leaves out, for a
 * reason written out as a line and for a screen reader. A chip never says more than its long form can back: a
 * reason whose span cannot be named is not given (Lyra-comms, 24 Dec 2026). `from` is the record behind it and its
 * day ("Award record · 11 Sep"), for a reason that does not come from the day's prices.
 */
export type WatchReason = { short: string; long: string; from?: string };

/** How many names Home's card lists. The rest are on the radar, one tap from the card's last row. */
export const WATCH_SHOWN = 3;

/** Volume this many times its usual (the 20-day average) or more is worth saying. Under it, it is a normal day. */
export const VOLUME_REASON_FROM = 1.5;

type Facts = Pick<SignalRow, 'volumeRatio' | 'distanceFromLow' | 'priceVsSma50' | 'scoredOn' | 'scoredDay' | 'priceFinal' | 'sample'>;

const known = (value: number | null | undefined): value is number => typeof value === 'number' && Number.isFinite(value);

/** "2", "2.4": one decimal, and no ".0". */
const oneDecimal = (value: number) => String(Math.round(value * 10) / 10);

/** The exchange's own day in words, "Wed" or "Wednesday"; null when the row names no real day. */
function weekdayOf(day: string | null | undefined, weekday: 'short' | 'long'): string | null {
  if (!day || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  const noon = new Date(`${day}T12:00:00Z`);
  return Number.isFinite(noon.getTime()) ? noon.toLocaleDateString('en-AU', { weekday, timeZone: 'UTC' }) : null;
}

/**
 * Volume against usual. While a session is open the price beside it is live and the volume is the last full
 * day's, so the reason names that day; with no day to name, it is not given. After the close both are one day's.
 */
function volumeReason(signal: Facts): WatchReason | null {
  if (!known(signal.volumeRatio) || signal.volumeRatio < VOLUME_REASON_FROM) return null;
  const times = oneDecimal(signal.volumeRatio);
  if (signal.priceFinal !== false) return { short: `Volume ${times}x usual`, long: `Volume ${times} times its 20-day average` };
  const short = weekdayOf(signal.scoredDay, 'short');
  const long = weekdayOf(signal.scoredDay, 'long');
  return short && long ? { short: `Volume ${times}x usual on ${short}`, long: `Volume on ${long} ${times} times its 20-day average` } : null;
}

/**
 * The reasons for one name, strongest call on attention first: its volume against usual, how near it is to its
 * low, then where it sits against its 50-day average. A fact that is not true, or was not read, gives none.
 *
 * Only for a row read on daily bars. A row kept from the hourly scan counts hours: its volume is one hour
 * against the last 20 hours and its 50 is 50 hours, so none of these words would be true of it (bar-basis.ts).
 * `solo` is the no-account screen, whose rows are always read on daily bars.
 *
 * While a session is open the engine reads the last finished day (live-signals.ts), so the volume, the distance
 * from the low and the 50-day gap are that day's; only the day's move is live. No long form says "now".
 *
 * Near its low says where the price is, never that it turned: the row does not hold the day the low was made,
 * so it cannot back a bounce (Lyra-correctness, 24 Dec 2026).
 */
export function watchReasons(signal: Facts, solo = false): WatchReason[] {
  if (isStoredRead(signal, solo)) return [];
  const reasons: WatchReason[] = [];
  const volume = volumeReason(signal);
  if (volume) reasons.push(volume);
  // Within the engine's own "near its low" band (reading-words.ts).
  if (known(signal.distanceFromLow) && signal.distanceFromLow >= 0 && signal.distanceFromLow <= NEAR_LOW_PCT) {
    const above = Math.round(signal.distanceFromLow);
    const long = signal.distanceFromLow === 0 ? 'At its 60-day low' : `${above === 0 ? 'Less than 1' : above}% above its 60-day low`;
    reasons.push({ short: 'Near its 60-day low', long });
  }
  if (known(signal.priceVsSma50) && signal.priceVsSma50 > 0) {
    const above = Math.round(signal.priceVsSma50);
    reasons.push({ short: 'Above its 50-day line', long: `${above === 0 ? 'Less than 1' : above}% above its 50-day average` });
  }
  return reasons;
}

export type OneToWatch = { signal: SignalRow; reasons: WatchReason[] };

/**
 * Highest score first. Equal scores: the newest day scored, then the symbol, so the order holds still between two
 * reads. Not `lastUpdated`, which is when each name's price answer was fetched and moves every few minutes.
 */
function inOrder(a: SignalRow, b: SignalRow): number {
  const byText = (left: string, right: string) => (left < right ? -1 : left > right ? 1 : 0);
  return byScoreDesc(a, b) || byText(b.scoredDay ?? '', a.scoredDay ?? '') || byText(a.symbol, b.symbol);
}

/**
 * The ones to watch: a name the engine's own status calls a strong setup, that is not an example, that the
 * reader neither watches nor holds (`mine`), and that has at least one reason to show. A name with none is not
 * listed. The score orders the list and is never shown with it.
 *
 * `unread` counts the names left out only because their row is the hourly scan's, so no reason could be read
 * for them. With no names and some unread, "nothing to watch" would not be true, and the card must not say it.
 */
export function onesToWatch(signals: readonly SignalRow[], mine: readonly string[], solo = false): { ones: OneToWatch[]; unread: number } {
  const have = new Set(mine);
  const strong = signals.filter((signal) => !signal.sample && isStrongSetup(signal.status) && isKnown(signal.score) && !have.has(signal.symbol)).sort(inOrder);
  return {
    ones: strong.map((signal) => ({ signal, reasons: watchReasons(signal, solo) })).filter((one) => one.reasons.length > 0),
    unread: strong.filter((signal) => isStoredRead(signal, solo)).length,
  };
}
