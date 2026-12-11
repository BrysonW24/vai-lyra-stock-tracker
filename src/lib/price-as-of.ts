/**
 * "As of" for a price (board row 517): the session the figure is from, read from the stamp of the
 * newest bar or quote, in the exchange's own zone. A price from today's open session reads as a
 * time ("15:42 New York"); any other as the close of its day ("close, Wed 9 Dec"). It is stale when
 * more than one trading day has passed since that day, so a price that stopped updating says so.
 * No stamp, no mark: nothing is guessed.
 */
import { sessionDay } from '@/lib/saved-price-since';

export interface PriceAsOf {
  /** "close, Wed 9 Dec" or "15:42 New York". */
  label: string;
  stale: boolean;
}

const isSydney = (symbol: string) => symbol.toUpperCase().endsWith('.AX');
const zoneOf = (symbol: string) => (isSydney(symbol) ? 'Australia/Sydney' : 'America/New_York');
const placeOf = (symbol: string) => (isSydney(symbol) ? 'Sydney' : 'New York');

const dayIn = (at: Date, zone: string): string => new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(at);

/** Whole weekdays from `from` to `to` (YYYY-MM-DD), not counting `from` itself. */
function weekdaysBetween(from: string, to: string): number {
  let count = 0;
  const cursor = new Date(`${from}T00:00:00Z`);
  const end = new Date(`${to}T00:00:00Z`);
  while (cursor < end) {
    cursor.setUTCDate(cursor.getUTCDate() + 1);
    const day = cursor.getUTCDay();
    if (day !== 0 && day !== 6) count += 1;
  }
  return count;
}

export function priceAsOf(stamp: string | null | undefined, symbol: string, now: Date = new Date()): PriceAsOf | null {
  const at = stamp ? new Date(stamp) : null;
  if (!at || !Number.isFinite(at.getTime())) return null;
  const zone = zoneOf(symbol);
  const barDay = dayIn(at, zone);
  const today = dayIn(now, zone);
  const stale = weekdaysBetween(barDay, today) > 1;
  const today_ = barDay === today;
  const inSession = today_ && sessionDay(at.toISOString(), symbol) === barDay;
  if (inSession && now.getTime() - at.getTime() < 6 * 3_600_000 && now.getTime() >= at.getTime()) {
    const time = new Intl.DateTimeFormat('en-GB', { timeZone: zone, hour: '2-digit', minute: '2-digit', hour12: false }).format(at);
    return { label: `${time} ${placeOf(symbol)}`, stale };
  }
  const label = new Intl.DateTimeFormat('en-AU', { timeZone: zone, weekday: 'short', day: 'numeric', month: 'short' }).format(at).replace(',', '');
  return { label: `close, ${label}`, stale };
}

/** Reader clock for a current-session quote. Keep the exchange clock beside it so the session is clear. */
export function watchPriceAsOf(stamp: string | null | undefined, symbol: string, readerZone: string, now: Date = new Date()): PriceAsOf | null {
  const market = priceAsOf(stamp, symbol, now);
  if (!market || market.label.startsWith('close,')) return market;
  const at = new Date(stamp!);
  try {
    const local = new Intl.DateTimeFormat('en-AU', {
      timeZone: readerZone, weekday: 'short', day: 'numeric', month: 'short',
      hour: '2-digit', minute: '2-digit', hour12: false,
    }).format(at).replaceAll(',', '');
    const readerPlace = readerZone === 'Australia/Sydney' ? 'Sydney' : readerZone === 'America/New_York' ? 'New York' : readerZone;
    return { ...market, label: `${local} ${readerPlace}${readerZone === zoneOf(symbol) ? '' : ` (${market.label} market time)`}` };
  } catch {
    return market;
  }
}
