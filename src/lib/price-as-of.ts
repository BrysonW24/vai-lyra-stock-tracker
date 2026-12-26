/**
 * "As of" for a price (board row 517): the session the figure is from, read from the stamp of the
 * newest bar or quote, in the exchange's own zone. A price from today's open session reads as a
 * time ("15:42 New York"); any other as the close of its day ("close, Wed 9 Dec"). It is stale when
 * more than one trading day, by the exchange's own holiday calendar, has passed since that day, so a price that stopped updating says so.
 * No stamp, no mark: nothing is guessed.
 */
import type { PortfolioHolding } from '@/types/scanner';
import { dateWords } from '@/lib/date-words';
import { sessionDay } from '@/lib/saved-price-since';
import { dayInWords, localDayIso } from '@/lib/local-day';
import { exchangeOf, isTradingDayOn, tradingDaysBetween, US_MARKET_HALF_DAYS } from '@/lib/market-calendar';

export interface PriceAsOf {
  /** "close, Wed 9 Dec" or "15:42 New York". */
  label: string;
  stale: boolean;
}

/** Where a listing trades, by its suffix. A suffix not listed here is not guessed to be New York. */
const LISTINGS: Record<string, { zone: string; place: string }> = {
  AX: { zone: 'Australia/Sydney', place: 'Sydney' },
  L: { zone: 'Europe/London', place: 'London' },
  TO: { zone: 'America/Toronto', place: 'Toronto' },
  V: { zone: 'America/Toronto', place: 'Toronto' },
  NE: { zone: 'America/Toronto', place: 'Toronto' },
  HK: { zone: 'Asia/Hong_Kong', place: 'Hong Kong' },
  T: { zone: 'Asia/Tokyo', place: 'Tokyo' },
  NZ: { zone: 'Pacific/Auckland', place: 'Auckland' },
  SI: { zone: 'Asia/Singapore', place: 'Singapore' },
  KS: { zone: 'Asia/Seoul', place: 'Seoul' },
  DE: { zone: 'Europe/Berlin', place: 'Frankfurt' },
  F: { zone: 'Europe/Berlin', place: 'Frankfurt' },
  PA: { zone: 'Europe/Paris', place: 'Paris' },
  AS: { zone: 'Europe/Amsterdam', place: 'Amsterdam' },
  SW: { zone: 'Europe/Zurich', place: 'Zurich' },
};
const NEW_YORK = { zone: 'America/New_York', place: 'New York' };
const UNPLACED = { zone: 'UTC', place: 'UTC' };

/**
 * The clock a listing's prices are read on. A plain symbol, or one with a share class (BRK.B, BRK-B),
 * is a US listing. A suffix Lyra does not know is read on UTC and says so, never as New York.
 */
export function listingOf(symbol: string): { zone: string; place: string; sessions: 'US' | 'ASX' | null } {
  const upper = symbol.toUpperCase();
  const suffix = upper.includes('.') ? upper.slice(upper.lastIndexOf('.') + 1) : '';
  if (!suffix || /^[A-C]$/.test(suffix)) return { ...NEW_YORK, sessions: 'US' };
  if (suffix === 'AX') return { ...LISTINGS.AX, sessions: 'ASX' };
  return { ...(LISTINGS[suffix] ?? UNPLACED), sessions: null };
}

const zoneOf = (symbol: string) => listingOf(symbol).zone;
const placeOf = (symbol: string) => listingOf(symbol).place;

/** Weekdays from `from` to `to`, counting `to` and not `from`: for an exchange whose holidays Lyra does not hold. */
function weekdaysBetween(from: string, to: string): number {
  let count = 0;
  const cursor = new Date(`${from}T00:00:00Z`);
  const end = new Date(`${to}T00:00:00Z`);
  while (cursor < end) {
    cursor.setUTCDate(cursor.getUTCDate() + 1);
    if (cursor.getUTCDay() !== 0 && cursor.getUTCDay() !== 6) count += 1;
  }
  return count;
}

const dayIn = (at: Date, zone: string): string => localDayIso(at, zone);

export function priceAsOf(stamp: string | null | undefined, symbol: string, now: Date = new Date()): PriceAsOf | null {
  const at = stamp ? new Date(stamp) : null;
  if (!at || !Number.isFinite(at.getTime())) return null;
  const { zone, sessions } = listingOf(symbol);
  const barDay = dayIn(at, zone);
  const today = dayIn(now, zone);
  // Trading days by the exchange's own calendar: a holiday is not a day the price should have moved (Christmas, New Year).
  // For an exchange whose calendar Lyra does not hold, weekdays.
  const stale = (sessions ? tradingDaysBetween(barDay, today, exchangeOf(symbol)) : weekdaysBetween(barDay, today)) > 1;
  const today_ = barDay === today;
  // The session's opening time is known for New York and Sydney; elsewhere the same local day is as far as it goes.
  const inSession = today_ && (!sessions || sessionDay(at.toISOString(), symbol) === barDay);
  if (inSession && now.getTime() - at.getTime() < 6 * 3_600_000 && now.getTime() >= at.getTime()) {
    const time = new Intl.DateTimeFormat('en-GB', { timeZone: zone, hour: '2-digit', minute: '2-digit', hour12: false }).format(at);
    return { label: `${time} ${placeOf(symbol)}`, stale };
  }
  const label = new Intl.DateTimeFormat('en-AU', { timeZone: zone, weekday: 'short', day: 'numeric', month: 'short' }).format(at).replace(',', '');
  return { label: `close, ${label}`, stale };
}

/** A scan's time on its exchange's own clock: "Fri 18 Dec, 15:32 New York". Null with no stamp. */
export function scanTimeWords(stamp: string | null | undefined, symbol: string): string | null {
  const at = stamp ? new Date(stamp) : null;
  if (!at || !Number.isFinite(at.getTime())) return null;
  const zone = zoneOf(symbol);
  const day = new Intl.DateTimeFormat('en-AU', { timeZone: zone, weekday: 'short', day: 'numeric', month: 'short' }).format(at).replace(',', '');
  const time = new Intl.DateTimeFormat('en-GB', { timeZone: zone, hour: '2-digit', minute: '2-digit', hour12: false }).format(at);
  return `${day}, ${time} ${placeOf(symbol)}`;
}

/** Reader clock for a current-session quote. Keep the exchange clock beside it so the session is clear. */
export function watchPriceAsOf(stamp: string | null | undefined, symbol: string, readerZone: string, now: Date = new Date()): PriceAsOf | null {
  const market = priceAsOf(stamp, symbol, now);
  if (!market || market.label.startsWith('close,')) return market;
  const at = new Date(stamp!);
  try {
    const words = dateWords(at, readerZone);
    if (!words) return market;
    const local = `${words.weekday} ${words.day} ${words.month} ${words.clock24}`;
    const readerPlace = readerZone === 'Australia/Sydney' ? 'Sydney' : readerZone === 'America/New_York' ? 'New York' : readerZone;
    return { ...market, label: `${local} ${readerPlace}${readerZone === zoneOf(symbol) ? '' : ` (${market.label} market time)`}` };
  } catch {
    return market;
  }
}

/** What a row knows about when its price was read, as PriceAsOf reads it. */
export interface PriceStamp {
  stamp?: string | null;
  symbol: string;
  sessionDate?: string;
  priceDay?: string | null;
  priceFinal?: boolean;
}

/** What a holding knows about when its price is from, as PriceAsOf reads it. */
export const priceStampOf = (holding: PortfolioHolding): PriceStamp =>
  ({ stamp: holding.priceAsOf, symbol: holding.symbol, sessionDate: holding.priceSessionDate, priceDay: holding.priceBarDay, priceFinal: holding.priceFinal });

/**
 * The close a price is from, in words ("Fri 11 Dec"), for the one line under a list. Null for a price
 * from an open session, one with no stamp, or a stale one: those keep their own mark on their row.
 */
export function closeDayOf(price: PriceStamp, now: Date = new Date()): string | null {
  if (price.priceDay) {
    if (price.priceFinal === false) return null;
    return priceAsOf(`${price.priceDay}T12:00:00Z`, price.symbol, now)?.stale ? null : dayInWords(price.priceDay);
  }
  const read = priceAsOf(price.stamp, price.symbol, now);
  if (price.sessionDate) return read?.stale ? null : dayInWords(price.sessionDate);
  if (!read || read.stale || !read.label.startsWith('close, ')) return null;
  return read.label.slice('close, '.length);
}

/** The one close every price shares, or null when there are none, they differ, or one is not a close. */
export function sharedCloseDay(prices: readonly PriceStamp[], now: Date = new Date()): string | null {
  if (prices.length === 0) return null;
  const days = new Set(prices.map((price) => closeDayOf(price, now)));
  const [day] = [...days];
  return days.size === 1 && day ? day : null;
}

/**
 * As priceAsOf, but a finished session's price is dated by its bar's own exchange day where the read
 * knows it. The stamp can be when Lyra read the prices, which can fall on a weekend or before the
 * open; the bar's day cannot, so a price is never called a Sunday's close. A session still open keeps
 * the stamp's time.
 */
export function barPriceAsOf(price: PriceStamp, now: Date = new Date()): PriceAsOf | null {
  if (!price.priceDay || price.priceFinal === false) return priceAsOf(price.stamp, price.symbol, now);
  const stale = priceAsOf(`${price.priceDay}T12:00:00Z`, price.symbol, now)?.stale ?? false;
  return { label: `close, ${dayInWords(price.priceDay)}`, stale };
}

/**
 * When a price is from, as a screen's source line writes it ("Prices: Yahoo Finance, Fri close"): the
 * weekday of a recent close, the full day of a stale one ("Fri 4 Dec close"), or the open session's
 * time ("15:42 New York"). Null without a stamp.
 */
export function sourceTimeWords(price: PriceStamp, now: Date = new Date()): string | null {
  const read = barPriceAsOf(price, now);
  if (!read) return null;
  if (!read.label.startsWith('close, ')) return read.label;
  const day = read.label.slice('close, '.length);
  return `${read.stale ? day : day.split(' ')[0]} close`;
}

/** The hour a session shuts on the exchange's own clock: 4pm, or 1pm on a New York half day. */
const shutHour = (day: string, exchange: 'US' | 'ASX') => (exchange === 'US' && US_MARKET_HALF_DAYS.has(day) ? 13 : 16);

const dayBefore = (day: string) => new Date(Date.parse(`${day}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);

/** `day` if the listing's exchange traded on it, else the last day before it that it did. US and ASX listings only. */
function tradingDayAtOrBefore(day: string, symbol: string): string {
  let at = day;
  while (!isTradingDayOn(at, exchangeOf(symbol))) at = dayBefore(at);
  return at;
}

/** The trading day a scan row's price is from (YYYY-MM-DD). Null when the row does not say. US and ASX listings only. */
export function priceDayOf(row: { symbol: string; priceDay?: string | null; lastUpdated?: string | null }): string | null {
  const day = row.priceDay ?? sessionDay(row.lastUpdated, row.symbol);
  return day && Number.isFinite(Date.parse(`${day}T00:00:00Z`)) ? tradingDayAtOrBefore(day, row.symbol) : null;
}

/**
 * The exchange's own day (YYYY-MM-DD) of a price, for any listing. A US or ASX price goes by its session. Lyra holds no
 * calendar for the other exchanges, so theirs is the day stored with the price, else the day there when it was stamped.
 */
export function exchangeDayOf(row: { symbol: string; priceDay?: string | null; lastUpdated?: string | null }): string | null {
  const { zone, sessions } = listingOf(row.symbol);
  if (sessions) return priceDayOf(row);
  const at = Date.parse(row.lastUpdated ?? '');
  return row.priceDay ?? (Number.isFinite(at) ? dayIn(new Date(at), zone) : null);
}

/**
 * The last session that has finished on the listing's exchange, by its own calendar and the closing hour `quoteWhen`
 * uses. A price from before this day is an old one. US and ASX listings only.
 */
export function lastFinishedSession(symbol: string, now: Date): string {
  const zone = zoneOf(symbol);
  const today = dayIn(now, zone);
  const closed = Number(new Intl.DateTimeFormat('en-GB', { timeZone: zone, hour: '2-digit', hour12: false }).format(now)) >= shutHour(today, exchangeOf(symbol));
  return tradingDayAtOrBefore(closed ? today : dayBefore(today), symbol);
}

/** The day a price stamped at `stamp` is from, on its listing's own clock. Null for a stamp that cannot be read. */
export function listingDay(symbol: string, stamp: string | null | undefined): string | null {
  const at = stamp ? new Date(stamp) : null;
  return at && Number.isFinite(at.getTime()) ? dayIn(at, zoneOf(symbol)) : null;
}

/** The scan stamps an hourly bar with the time it opened, so the bar that ends at the close is stamped up to an hour before. */
const BAR_MS = 3_600_000;

/**
 * What a scan's price from `day` is: from a session still `open`, from before that session's close (`early`), or its
 * `close`. Told from the bar's own stamp and the exchange's hours. US and ASX listings only.
 */
export function scanPriceReach(symbol: string, stamp: string | null | undefined, day: string, now: Date): 'open' | 'early' | 'close' {
  if (lastFinishedSession(symbol, now) < day) return 'open';
  const at = stamp ? Date.parse(stamp) : Number.NaN;
  return Number.isFinite(at) && lastFinishedSession(symbol, new Date(at + BAR_MS)) >= day ? 'close' : 'early';
}

/**
 * Where a screen's prices came from: "Yahoo Finance", or every source when a price names another. A price names its
 * source only when that is not Yahoo's own chart, as an Australian close can.
 */
export function priceSources(prices: readonly { priceSource?: string | null }[]): string {
  return [...new Set(prices.map((price) => price.priceSource || 'Yahoo Finance'))].sort((a, b) => Number(b === 'Yahoo Finance') - Number(a === 'Yahoo Finance')).join(' and ');
}

/** The source line's words for prices that share one close, with where they came from when it is given. */
export const lastCloseWords = (day: string, from?: string) => `Prices at the last close, ${day}${from ? `, ${from}` : ''}`;

/** When a looked-up price is from, for a sentence about it. */
export type QuoteWhen = { live: true } | { live: false; at: string };

/** A price this fresh, from a session still open, is the price "now". Yahoo's own delay is under this. */
const NOW_WINDOW_MS = 30 * 60_000;

/**
 * Whether a looked-up price may be called the price "now", and when it is from if not. "Now" needs a
 * stamp from the exchange's open session in the last half hour. Anything else is named: "Friday's
 * close" (a stamp at or after the session shut, or any earlier day), "the close on Fri 11 Dec" for one more than a trading day old, or "15:42 New York" for an
 * older price in a session still open. A price with no stamp and no session day is never "now".
 */
export function quoteWhen(quote: { symbol: string; asOf?: string | null; sessionDate?: string | null }, now: Date = new Date()): QuoteWhen {
  if (quote.sessionDate && /^\d{4}-\d{2}-\d{2}$/.test(quote.sessionDate)) return { live: false, at: `the close on ${dayInWords(quote.sessionDate)}` };
  const read = priceAsOf(quote.asOf, quote.symbol, now);
  if (!read) return { live: false, at: 'its last close' };
  const at = new Date(quote.asOf!);
  const { zone, sessions } = listingOf(quote.symbol);
  // Lyra knows the session hours of New York and Sydney only, so a price from anywhere else is never
  // called the price now: it is given with its own time and place.
  if (!sessions) {
    if (!read.label.startsWith('close, ')) return { live: false, at: read.label };
    const place = placeOf(quote.symbol);
    return { live: false, at: `the close on ${read.label.slice('close, '.length)} (${place})` };
  }
  // A stamp at or after the exchange shut, on its own clock, is the day's closing price, not one still moving.
  const shutAt = shutHour(dayIn(at, zone), sessions);
  const atClose = Number(new Intl.DateTimeFormat('en-GB', { timeZone: zone, hour: '2-digit', hour12: false }).format(at)) >= shutAt;
  if (!read.label.startsWith('close, ') && !atClose) {
    const age = now.getTime() - at.getTime();
    // After the exchange has shut for the day, its last price before the bell is not the price now,
    // and it is not the closing price either (that comes from the closing auction): it says its time.
    const shut = Number(new Intl.DateTimeFormat('en-GB', { timeZone: zone, hour: '2-digit', hour12: false }).format(now)) >= shutAt;
    return age >= 0 && age < NOW_WINDOW_MS && !read.stale && !shut ? { live: true } : { live: false, at: read.label };
  }
  if (read.stale && !read.label.startsWith('close, ')) return { live: false, at: read.label };
  if (read.stale) return { live: false, at: `the close on ${read.label.slice('close, '.length)}` };
  const weekday = new Intl.DateTimeFormat('en-AU', { timeZone: zone, weekday: 'long' }).format(at);
  return { live: false, at: `${weekday}'s close` };
}

/** "NVDA is $127.53 now." or "NVDA was $141.22 at Friday's close.": the one sentence for a looked-up price. */
export function quotedPriceLine(symbol: string, money: string, when: QuoteWhen): string {
  return when.live ? `${symbol} is ${money} now.` : `${symbol} was ${money} at ${when.at}.`;
}

/** "now" or "at Friday's close": the tail of a line that has already given the price. */
export const quoteWhenWords = (when: QuoteWhen): string => (when.live ? 'now' : `at ${when.at}`);
