/** What setup keeps of a looked-up price, and the day it says beside it. */
import type { TickerLookup } from './TickerLookupInput';
import { localDayIso } from '@/lib/local-day';
import { listingOf } from '@/lib/price-as-of';

const DAY_MONTH = new Intl.DateTimeFormat('en-AU', { day: 'numeric', month: 'short', timeZone: 'UTC' });

/**
 * "as of 9 Dec" for a looked-up price, so a price is never shown without its date. The day is its exchange's own:
 * a New York close is already the next day in Sydney. Empty when unknown.
 */
export function priceAsOfLabel(asOf: string | null | undefined, symbol: string): string {
  if (!asOf || Number.isNaN(Date.parse(asOf))) return '';
  return `as of ${DAY_MONTH.format(new Date(`${localDayIso(new Date(asOf), listingOf(symbol).zone)}T12:00:00Z`))}`;
}

/** What a looked-up price leaves on the row it is added to: the price, its currency, its day and who it came from. */
export const pricedFrom = (r: TickerLookup) => ({
  lastPrice: r.price ?? undefined,
  currency: r.currency ?? undefined,
  priceAsOf: r.asOf ?? undefined,
  priceSessionDate: r.sessionDate,
  priceSource: r.source,
});

/** The day under a row's price. A close with no time has its trading day, which is said as written and never moved to another zone. */
export function rowPriceDay(row: { symbol: string; priceAsOf?: string; priceSessionDate?: string }): string {
  if (row.priceAsOf || !/^\d{4}-\d{2}-\d{2}$/.test(row.priceSessionDate ?? '')) return priceAsOfLabel(row.priceAsOf, row.symbol);
  return `as of ${DAY_MONTH.format(new Date(`${row.priceSessionDate}T12:00:00Z`))}`;
}
