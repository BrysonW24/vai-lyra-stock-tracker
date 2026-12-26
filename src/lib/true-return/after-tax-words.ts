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
import { AFTER_TAX_LEAVES_OUT, AFTER_TAX_RULES, DISCOUNT, type AfterTax, type TaxRule, type TaxSum } from '@/lib/true-return/after-tax';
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

/**
 * One year's sums in whole dollars that add up: the gains, less the losses, less the discount, is what is taxed. The
 * discount takes up the rounding, or the losses do when there is no discount, so nothing is shown that is not there.
 */
function inWhole(year: TaxSum) {
  const gains = Math.round(year.shortGains + year.longGains);
  const short = Math.round(year.shortGains);
  const taxable = Math.round(year.taxable);
  const discount = year.discount > 0 ? Math.max(0, gains - Math.round(year.lossesUsed) - taxable) : 0;
  return { gains, short, long: gains - short, losses: gains - discount - taxable, discount, taxable, tax: Math.round(year.tax) };
}

const lossesLabel = (earlierLosses: number) => (earlierLosses > 0 ? 'Losses taken off, with earlier years' : 'Losses taken off');

/** The sums as steps, the same whole dollars as the table under them. */
export function sumSteps(year: TaxSum, taxPct: number, earlierLosses: number): SumRow[] {
  const { gains, losses, discount, taxable, tax } = inWhole(year);
  const pct = (part: number) => (gains > 0 ? (part / gains) * 100 : 0);
  const minus = (value: number) => (value > 0 ? `-${aud(value)}` : aud(0));
  return [
    { label: 'Gains', value: aud(gains), from: 0, length: pct(gains), off: false },
    { label: lossesLabel(earlierLosses), value: minus(losses), from: pct(gains - losses), length: pct(losses), off: true },
    { label: `12-month discount, ${DISCOUNT * 100}%`, value: minus(discount), from: pct(taxable), length: pct(discount), off: true },
    { label: 'Gain that is taxed', value: aud(taxable), from: 0, length: pct(taxable), off: false },
    { label: `Tax at ${taxPct}%`, value: aud(tax), from: 0, length: pct(tax), off: false },
  ];
}

/** "A$1,440 less A$224 on shares already sold is A$1,216." A tax is never shown below zero. Null when nothing was sold or nothing is held. */
export function lessSold(read: AfterTax): string | null {
  if (!read.held || !read.sold) return null;
  const more = added(read);
  const [all, sold] = [aud(Math.round(read.held.year.tax)), aud(Math.round(read.sold.tax))];
  return more < 0 ? `${all} is ${aud(-more)} less than the ${sold} on shares already sold.` : `${all} less ${sold} on shares already sold is ${aud(more)}.`;
}

export function sumTable({ sold, held }: AfterTax, taxPct: number, earlierLosses: number): { names: string[]; rows: Array<{ measure: string; values: Array<{ text: string }> }> } {
  const years = [...(sold ? [{ name: 'Sold', year: inWhole(sold) }] : []), ...(held ? [{ name: sold ? 'With all' : 'If sold', year: inWhole(held.year) }] : [])];
  const row = (measure: string, of: (year: ReturnType<typeof inWhole>) => number) => ({ measure, values: years.map(({ year }) => ({ text: aud(of(year)) })) });
  return {
    names: years.map(({ name }) => name),
    rows: [
      row('Gains, held 12 months or less', (year) => year.short),
      row('Gains, held over 12 months', (year) => year.long),
      row(lossesLabel(earlierLosses), (year) => year.losses),
      row('12-month discount', (year) => year.discount),
      row('Gain that is taxed', (year) => year.taxable),
      row(`Tax at ${taxPct}%`, (year) => year.tax),
    ],
  };
}

type Sold = Parcels['parcels'][number] & { atAverage?: boolean };

/**
 * The book without the sales kept at an average price, and those sales. What an average cost is worth to the tax
 * office depends on the shares all being bought on one day, which the record does not show, so such a sale is named
 * and not counted.
 */
export function withoutAverage(book: Parcels): { book: Parcels; average: Sold[] } {
  const atAverage = (parcel: Sold) => Boolean(parcel.soldOn && parcel.atAverage);
  return { book: { ...book, parcels: book.parcels.filter((parcel) => !atAverage(parcel)) }, average: book.parcels.filter(atAverage) };
}

export const averageThisYear = (average: Sold[], today: string) => average.filter(({ soldOn }) => soldOn && taxYearOf(soldOn) === taxYearOf(today));

/** The same sales as rows of "Not counted", each once. */
export const averageRows = (average: Sold[]) => [
  ...new Map(average.map(({ symbol, soldOn }) => [`${symbol} ${soldOn}`, { name: displaySymbol(symbol), why: `Kept at an average price, sold ${writtenDay(soldOn!)}` }])).values(),
];

export const AVERAGE_LEFT_OUT = "A sale kept at an average price is not in this, so this year's tax may differ.";
export const SALES_LEFT_OUT = 'Your saved sales could not be read, so they are not in this.';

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
/** Said on the answer and on its sums, so that a reader who sold nothing sees the year too. */
export const forTaxYear = ({ taxYear }: AfterTax) => `For the tax year ${taxYear}`;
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

/**
 * What the estimate leaves out, in the drawing's two groups. A sale recorded in Ask to an account is kept at the
 * average, so it is said not to be counted, and that what is still held of that share keeps the same average.
 */
export function leavesOut(book: Parcels, average: Sold[]): { you: string[]; shares: string[] } {
  const stillHeld = average.some(({ symbol }) => book.parcels.some((parcel) => parcel.symbol === symbol && !parcel.soldOn));
  const atAverage = [
    ...(average.length ? ['A sale you recorded in Ask is kept at the average price you paid, so it is not counted.'] : []),
    ...(stillHeld ? ['What you still hold of that share is counted at the same average, which may not be what those shares cost.'] : []),
  ];
  return { you: YOU, shares: [...FIRST_SOLD, ...atAverage, ...COUNTED, ...(hasUsd(book) ? US_DOLLARS : [])] };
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
