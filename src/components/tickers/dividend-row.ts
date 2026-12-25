/**
 * The Dividend row of "How it makes money" (mockups/ticker-v3.html, frame 1d): the newest dividend with its ex-date,
 * and the last 12 months of dividends as a share of the price. Every figure is Yahoo Finance's, from the history Lyra
 * already reads for Portfolio. No date or amount is worked out for a dividend that has not been announced.
 *
 * The percent is what was paid, so it says nothing true about a company that has since cut or stopped its dividend.
 * Such a row says which of the two it is, and has no percent.
 */
import { paidWords } from '@/components/tickers/share-words';
import { localDayIso, dayLabel, writtenDay } from '@/lib/local-day';
import { readActions, type CorporateActions, type Dividend } from '@/lib/market/corporate-actions';
import { yearOfDividends } from '@/lib/portfolio-figures';
import { barPriceAsOf, type PriceStamp } from '@/lib/price-as-of';
import { isRetired } from '@/lib/retired-symbols';

/** The price the page shows, with the day or time it is from. */
export type PagePrice = PriceStamp & { price: number };

export interface DividendRow {
  second: string;
  /** "0.6%", shown over "last 12 months". Absent with no dividends in them, after a cut or a stop, or with no price that has a day. */
  yearly?: string;
  /** The card's own line on where the row is from; absent when nothing was read. */
  source?: string;
}

const NOT_READ: DividendRow = { second: 'Not read just now' };

const DAY_MS = 86_400_000;
/** How far past its own longest recent wait a dividend may run before the row says none has come since. */
const LATE_DAYS = 45;

/** True when the next dividend is well overdue by the company's own last few waits. One dividend alone sets no wait. */
function overdue(paid: string[], asOf: Date): boolean {
  const days = paid.slice(-5).map((day) => Date.parse(day) / DAY_MS);
  const waits = days.slice(1).map((day, i) => day - days[i]!);
  return waits.length > 0 && asOf.getTime() / DAY_MS - days.at(-1)! > Math.max(...waits) + LATE_DAYS;
}

/** How far from a year before the newest dividend its fellow may fall: the same quarter's, half's or year's. */
const FELLOW_DAYS = 45;

/**
 * The amount the newest dividend is down from, or null when it is not down. It is set beside the one paid about a year
 * before, so a special, or a final beside an interim, is not taken for a cut. With none about a year back it is set
 * beside the most paid in the last 12 months. Yahoo restates old amounts after a split, so a hair's difference is rounding.
 */
function downFrom(newest: Dividend, all: Dividend[], recent: Dividend[]): { amount: number; when: string } | null {
  const off = (dividend: Dividend) => Math.abs((Date.parse(newest.exDate) - Date.parse(dividend.exDate)) / DAY_MS - 365);
  const fellow = all.filter((dividend) => off(dividend) <= FELLOW_DAYS).sort((a, b) => off(a) - off(b))[0];
  const amount = fellow?.amount ?? Math.max(0, ...recent.map((dividend) => dividend.amount));
  return newest.amount < amount * 0.995 ? { amount, when: fellow ? 'a year before' : 'in the last 12 months' } : null;
}

/** The row for a read that has already happened. `read` is null when no source answered. */
export function dividendRow(read: CorporateActions | null, price: PagePrice | null, now: Date = new Date()): DividendRow {
  if (!read) return NOT_READ;
  // Every wait and window ends on the day Yahoo was read: an old record says nothing about the days since.
  const asOf = new Date(read.readAt);
  const { recent, upcoming } = yearOfDividends({ ...read, closes: {} }, price?.symbol ?? '', asOf);
  const from = `Dividends: Yahoo Finance, read ${dayLabel(localDayIso(new Date(read.readAt), 'Australia/Sydney'))}`;
  const newest = upcoming[0] ?? recent[0];
  if (!newest) return { second: 'None in the last 12 months', source: `${from}.` };
  // The card is in US dollars, so an amount in any other money, or in none named, is not printed as if it were.
  // No money named is not the same as another money: Yahoo's own currency lookup can fail for a US company.
  if (read.currency !== 'USD') return { second: `Ex-date ${writtenDay(newest.exDate)}, ${read.currency ? 'amount not in US dollars' : 'currency not known'}`, source: `${from}.` };
  const said = `${paidWords(newest.amount)} a share, ex-date ${writtenDay(newest.exDate)}`;
  const cut = downFrom(newest, read.dividends, recent);
  const stopped = !upcoming.length && overdue(read.dividends.map((dividend) => dividend.exDate).sort(), asOf);
  const second = `${said}${cut ? `, down from ${paidWords(cut.amount)} ${cut.when}` : ''}${stopped ? ', none since' : ''}`;
  const at = price && price.price > 0 ? barPriceAsOf(price, now)?.label.replace(/^close, (.+)$/, '$1 close') : null;
  if (!recent.length || !at || cut || stopped) return { second, source: `${from}.` };
  const share = (100 * recent.reduce((sum, dividend) => sum + dividend.amount, 0)) / price!.price;
  // Under a twentieth of a percent keeps its digits, so a small one never reads as nought.
  return { second, yearly: `${share < 0.05 ? Number(share.toPrecision(1)) : share.toFixed(1)}%`, source: `${from}. The percent is the last 12 months of them over the price at ${at}.` };
}

/** How long the card's own figures may wait for this one row. Stored dividends answer well inside it. */
const WAIT_MS = 1_500;

/** A retired ticker may now be another company's, so its dividends are never asked for. */
export async function readDividendRow(price: PagePrice): Promise<DividendRow> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<null>((resolve) => { timer = setTimeout(() => resolve(null), WAIT_MS); });
  const read = async () => ((await isRetired(price.symbol)) ? null : readActions(price.symbol));
  try {
    return dividendRow(await Promise.race([read(), late]), price);
  } catch {
    return NOT_READ;
  } finally {
    clearTimeout(timer);
  }
}
