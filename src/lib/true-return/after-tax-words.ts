/**
 * What the after-tax page says and draws, from `afterTax`'s sums (portfolio-after-tax-v3.html). Pure: no figure is
 * worked out a second way here, only rounded so that each card adds up. What the reader types comes in as arguments,
 * is saved nowhere, and is never put in an address, a log or a question to Ask.
 */
import type { DailyRates } from '@/lib/market/aud-per-usd';
import { RATES_CREDIT, rateOn } from '@/lib/market/aud-per-usd';
import { displaySymbol } from '@/lib/format';
import { dayInWords, localDayIso, writtenDay } from '@/lib/local-day';
import { moneyNamed, wholeMoneyNamed } from '@/lib/money-named';
import { nameList } from '@/lib/portfolio-first-card';
import { closeDayOf, listingOf, priceSources, priceStampOf } from '@/lib/price-as-of';
import { AFTER_TAX_LEAVES_OUT, AFTER_TAX_RULES, type AfterTax, type TaxRule, type TaxSum } from '@/lib/true-return/after-tax';
import { taxYearOf } from '@/lib/true-return/sold-shares';
import type { Parcels } from '@/lib/true-return/true-return';
import type { PortfolioHolding } from '@/types/scanner';

export const aud = (value: number) => wholeMoneyNamed(value, 'AUD');

/** "32", "32.5" or "32%". Null for anything that is not a number from 0 to 100: it is never guessed at. */
export function rateTyped(text: string): number | null {
  const typed = text.trim().replace(/\s*%$/, '');
  const rate = /^\d+(\.\d+)?$|^\.\d+$/.test(typed) ? Number(typed) : NaN;
  return rate >= 0 && rate <= 100 ? rate : null;
}

/** "1,200", "$1200" or "A$1,200.50". Nothing typed is no losses. Null for anything else. */
export function lossesTyped(text: string): number | null {
  const typed = text.trim().replace(/^(A?\$)\s*/i, '');
  if (!text.trim()) return 0;
  return /^(\d+|\d{1,3}(,\d{3})+)(\.\d+)?$/.test(typed) ? Number(typed.replace(/,/g, '')) : null;
}

export interface KeptAndTax {
  kept: number;
  tax: number;
  whole: number;
  keptPct: number;
}

function split(worth: number, taxed: number): KeptAndTax {
  const whole = Math.round(worth);
  const tax = Math.min(whole, Math.max(0, taxed));
  return { kept: whole - tax, tax, whole, keptPct: whole > 0 ? Math.round(((whole - tax) / whole) * 100) : 100 };
}

/** The tax selling everything adds, as the difference of the two whole-dollar figures the page prints. */
const added = ({ held, sold }: AfterTax) => (held ? Math.round(held.year.tax) - Math.round(sold?.tax ?? 0) : 0);

/** The shares held, as if sold today. `off`: what it would take off this year's tax, which is never added to what is kept. */
export function heldCard(read: AfterTax): (KeptAndTax & { off: number; lossesLeft: number }) | null {
  if (!read.held) return null;
  const more = added(read);
  return { ...split(read.held.worth, more), off: Math.max(0, -more), lossesLeft: Math.round(read.held.year.lossesLeft) };
}

export const soldCard = (read: AfterTax): KeptAndTax | null => (read.sold ? split(read.sold.received, Math.round(read.sold.tax)) : null);

export interface SumRow {
  label: string;
  value: string;
  /** Where the bar starts and how long it is, in percent of the gains. */
  from: number;
  length: number;
  /** Taken off, so drawn hollow. */
  off: boolean;
}

/** The sums as steps, each in whole dollars, the discount taking up the rounding so that the steps add up. */
export function sumSteps(year: TaxSum, taxPct: number): SumRow[] {
  const gains = Math.round(year.shortGains + year.longGains);
  const losses = Math.round(year.lossesUsed);
  const taxable = Math.round(year.taxable);
  const discount = Math.max(0, gains - losses - taxable);
  const tax = Math.round(year.tax);
  const pct = (part: number) => (gains > 0 ? (part / gains) * 100 : 0);
  const minus = (value: number) => (value > 0 ? `-${aud(value)}` : aud(0));
  return [
    { label: 'Gains', value: aud(gains), from: 0, length: pct(gains), off: false },
    { label: 'Losses taken off', value: minus(losses), from: pct(gains - losses), length: pct(losses), off: true },
    { label: '12-month discount', value: minus(discount), from: pct(taxable), length: pct(discount), off: true },
    { label: 'Gain that is taxed', value: aud(taxable), from: 0, length: pct(taxable), off: false },
    { label: `Tax at ${taxPct}%`, value: aud(tax), from: 0, length: pct(tax), off: false },
  ];
}

/** "A$1,440 less A$224 on shares already sold is A$1,216." Null when nothing was sold or nothing is held. */
export function lessSold(read: AfterTax): string | null {
  if (!read.held || !read.sold) return null;
  const more = added(read);
  return `${aud(Math.round(read.held.year.tax))} less ${aud(Math.round(read.sold.tax))} on shares already sold is ${more < 0 ? '-' : ''}${aud(Math.abs(more))}.`;
}

export function sumTable({ sold, held }: AfterTax, taxPct: number, earlierLosses: number): { names: string[]; rows: Array<{ measure: string; values: Array<{ text: string }> }> } {
  const years = [...(sold ? [{ name: 'Sold', year: sold as TaxSum }] : []), ...(held ? [{ name: sold ? 'With all' : 'If sold', year: held.year }] : [])];
  const row = (measure: string, of: (year: TaxSum) => number) => ({ measure, values: years.map(({ year }) => ({ text: aud(Math.round(of(year))) })) });
  return {
    names: years.map(({ name }) => name),
    rows: [
      row('Gains, held 12 months or less', (year) => year.shortGains),
      row('Gains, held over 12 months', (year) => year.longGains),
      row(earlierLosses > 0 ? 'Losses taken off, with earlier years' : 'Losses taken off', (year) => year.lossesUsed),
      row('12-month discount', (year) => year.discount),
      row('Gain that is taxed', (year) => year.taxable),
      row(`Tax at ${taxPct}%`, (year) => year.tax),
    ],
  };
}

const WHY: Record<AfterTax['leftOut'][number]['reason'], string> = {
  unclear: 'Share count unclear after a split',
  price: 'No price',
  checking: 'Checking for a split',
  split: 'Split not checked',
  cost: 'No cost saved',
  date: 'No purchase date',
  early: 'Bought before the figures start',
  currency: 'Not in US or Australian dollars',
  record: 'Which purchase it came from is not known',
  edited: 'The record no longer shows what those shares cost',
  day: 'No sale date',
  twice: 'May be a sale already counted',
  rate: 'No exchange rate for a day it needs',
};

/** Each name not in the figures and why, once. A sale says its day, and a name partly counted says so. */
export function notCounted(book: Parcels, leftOut: AfterTax['leftOut']): Array<{ name: string; why: string }> {
  const out = new Map<string, { name: string; why: string }>();
  for (const { symbol, soldOn, reason } of leftOut) {
    const same = book.parcels.filter((parcel) => parcel.symbol === symbol && parcel.soldOn === soldOn).length;
    const missed = leftOut.filter((row) => row.symbol === symbol && row.soldOn === soldOn && (row.reason === 'rate' || row.reason === 'currency')).length;
    const why = `${WHY[reason]}${same > missed ? ', for part of it' : ''}${soldOn ? `, sold ${writtenDay(soldOn)}` : ''}`;
    out.set(`${symbol} ${why}`, { name: displaySymbol(symbol), why });
  }
  return [...out.values()];
}

const said = (start: string) => AFTER_TAX_LEAVES_OUT.filter((line) => line.startsWith(start));

export const ESTIMATE = 'An estimate, not tax advice';
export const ONE_HOLDING = said('Shares saved as one holding')[0]!;
export const HIGHER_RATE = said('A large gain')[0]!;

/**
 * Selling at a loss and buying back. Only what the tax office may do, with its own page: no advice. The page was found
 * by a web search on 26 Dec 2026 and has not been opened by a person, so no date is claimed for it.
 */
export const BOUGHT_BACK = {
  line: 'If you sell at a loss and buy the same shares back soon after, the tax office may not allow that loss.',
  page: 'Australian Taxation Office, on wash sales',
  url: 'https://www.ato.gov.au/media-centre/wash-sales-the-ato-is-cleaning-up-dirty-laundry',
};

const YOU = ['It is for a person', 'It uses one tax rate', 'A large gain', 'It counts only the shares', 'Other gains and losses'].flatMap(said);
const FIRST_SOLD = ['It takes the first shares', 'You may be able to choose'].flatMap(said);
const COUNTED = ['Shares saved as one holding', 'It leaves out brokerage', 'It leaves out tax on dividends'].flatMap(said);
const US_DOLLARS = ['US dollars are changed', 'The tax office uses Reserve Bank'].flatMap(said);
const AT_AVERAGE = ['A sale you recorded in Ask is counted at the average price you paid.', 'Its 12 months are counted from your first purchase of that share.'];

/**
 * What the estimate leaves out, in the drawing's two groups. Which shares count as sold is said by how each sale was
 * kept: a sale recorded in Ask to an account is at the average, so "first bought, first sold" would be untrue of it.
 */
export function leavesOut(book: Parcels): { you: string[]; shares: string[] } {
  const sales = book.parcels.filter(({ soldOn }) => soldOn) as Array<Parcels['parcels'][number] & { atAverage?: boolean }>;
  const average = sales.some(({ atAverage }) => atAverage);
  const oldest = !average || sales.some(({ atAverage }) => !atAverage);
  return { you: YOU, shares: [...(oldest ? FIRST_SOLD : []), ...(average ? AT_AVERAGE : []), ...COUNTED, ...(hasUsd(book) ? US_DOLLARS : [])] };
}

/** Only a rule whose page a person has opened. */
export const openedRules = (): TaxRule[] => AFTER_TAX_RULES.filter(({ opened, dated }) => opened && dated);
export const ruleSource = ({ page, dated }: TaxRule) => `${page}, updated ${dated}`;
export const NEW_RULE_SOURCE = openedRules().map(ruleSource)[0]!;
export const TAX_RULE_LINE = `Tax rule: Australian Taxation Office, updated ${openedRules()[0]!.dated}`;

export const hasUsd = ({ parcels }: Parcels) => parcels.some(({ currency }) => currency === 'USD');

/** The exchange's own day of a price, YYYY-MM-DD, or null when it has none. */
function priceDay(holding: PortfolioHolding): string | null {
  const day = holding.priceBarDay || holding.priceSessionDate;
  if (day) return day;
  const at = holding.priceAsOf ? new Date(holding.priceAsOf) : null;
  return at && Number.isFinite(at.getTime()) ? localDayIso(at, listingOf(holding.symbol).zone) : null;
}

/** Where the figures are from and their day. A book with no US dollars in it does not see the exchange rate. */
export function sourceLines({ book, holdings, rates, today, now = new Date() }: { book: Parcels; holdings: PortfolioHolding[]; rates: DailyRates | null; today: string; now?: Date }): string[] {
  const held = new Set(book.parcels.filter(({ soldOn }) => !soldOn).map(({ symbol }) => symbol));
  const priced = holdings.filter(({ symbol }) => held.has(symbol));
  const days = [...new Set(priced.map(priceDay))].sort();
  const closes = priced.every((holding) => closeDayOf(priceStampOf(holding), now) !== null);
  const words = days.map((day) => (day ? `${dayInWords(day)} ${day.slice(0, 4)}` : 'a day not given'));
  const prices = priced.length ? `${priceSources(priced)} ${closes ? 'closes' : 'prices'}, ${nameList(words)}` : null;
  if (!hasUsd(book) || !rates) return prices ? [prices] : [];
  const rate = rateOn(rates, today);
  const usdHeld = book.parcels.some(({ currency, soldOn }) => currency === 'USD' && !soldOn);
  const from = usdHeld && rate ? `US$1 = ${moneyNamed(rate.audPerUsd, 'AUD')}, ${RATES_CREDIT.name}, ${writtenDay(rate.published)}` : null;
  return [
    [prices, from].filter(Boolean).join(' · '),
    // The bank's terms: its name, and that Lyra worked the rate out.
    `${from ? '' : `Exchange rates: ${RATES_CREDIT.name}. `}Each purchase and sale is at its own day's rate, ${RATES_CREDIT.workedShort.charAt(0).toLowerCase()}${RATES_CREDIT.workedShort.slice(1)}`,
  ].filter(Boolean);
}

/** Whether anything was sold, or could not be counted as sold, in the tax year `today` is in. */
export const soldThisYear = (book: Parcels, today: string) => [...book.parcels, ...book.leftOut].some(({ soldOn }) => soldOn && taxYearOf(soldOn) === taxYearOf(today));
