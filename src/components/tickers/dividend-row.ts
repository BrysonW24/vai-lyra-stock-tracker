/**
 * The Dividend row of "How it makes money" (mockups/ticker-v3.html, frame 1d): the newest dividend with its ex-date,
 * and the last 12 months of dividends as a share of the price. Every figure is Yahoo Finance's, from the history Lyra
 * already reads for Portfolio. No date or amount is worked out for a dividend that has not been announced.
 */
import { paidWords } from '@/components/tickers/share-words';
import { localDayIso, dayLabel, writtenDay } from '@/lib/local-day';
import { readActions, type CorporateActions } from '@/lib/market/corporate-actions';
import { yearOfDividends } from '@/lib/portfolio-figures';
import { barPriceAsOf, type PriceStamp } from '@/lib/price-as-of';
import { isRetired } from '@/lib/retired-symbols';

/** The price the page shows, with the day or time it is from. */
export type PagePrice = PriceStamp & { price: number };

export interface DividendRow {
  second: string;
  /** "0.6%", shown over "a year". Absent when there is no year of dividends, or no price with a day to set it against. */
  yearly?: string;
  /** The card's own line on where the row is from; absent when nothing was read. */
  source?: string;
}

const NOT_READ: DividendRow = { second: 'Not read just now' };

/** The row for a read that has already happened. `read` is null when no source answered. */
export function dividendRow(read: CorporateActions | null, price: PagePrice | null, now: Date = new Date()): DividendRow {
  if (!read) return NOT_READ;
  const { recent, upcoming } = yearOfDividends({ ...read, closes: {} }, price?.symbol ?? '', now);
  const from = `Dividends: Yahoo Finance, read ${dayLabel(localDayIso(new Date(read.readAt), 'Australia/Sydney'))}`;
  const newest = upcoming[0] ?? recent[0];
  if (!newest) return { second: 'None in the last 12 months', source: `${from}.` };
  // The card is in US dollars, so an amount in any other money, or in none named, is not printed as if it were.
  if (read.currency !== 'USD') return { second: `Ex-date ${writtenDay(newest.exDate)}, amount not in US dollars`, source: `${from}.` };
  const second = `${paidWords(newest.amount)} a share, ex-date ${writtenDay(newest.exDate)}`;
  const at = price && price.price > 0 ? barPriceAsOf(price, now)?.label.replace(/^close, (.+)$/, '$1 close') : null;
  if (!recent.length || !at) return { second, source: `${from}.` };
  const share = (100 * recent.reduce((sum, dividend) => sum + dividend.amount, 0)) / price!.price;
  // Under a twentieth of a percent keeps its digits, so a small one never reads as nought.
  return { second, yearly: `${share < 0.05 ? Number(share.toPrecision(1)) : share.toFixed(1)}%`, source: `${from}, and the last 12 months of them against the price at ${at}.` };
}

/** A retired ticker may now be another company's, so its dividends are never asked for. */
export async function readDividendRow(price: PagePrice): Promise<DividendRow> {
  try {
    return dividendRow((await isRetired(price.symbol)) ? null : await readActions(price.symbol), price);
  } catch {
    return NOT_READ;
  }
}
