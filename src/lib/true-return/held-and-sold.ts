/**
 * Portfolio's one return, held and sold shares together: which currency it is in, and what it says. The sum is
 * `trueReturnIn`'s and the sales are `everySale`'s; nothing is worked out again here. Pure.
 *
 * A figure that cannot be given is said, never shown as zero, and a sale that cannot be costed is left out by name
 * and counted.
 */
import { formatSignedPercent } from '@/lib/format';
import { RATES_CREDIT, type DailyRates } from '@/lib/market/aud-per-usd';
import { moneyNamed, signedMoneyNamed } from '@/lib/money-named';
import { nameList } from '@/lib/portfolio-first-card';
import { isPriced, SHARES_UNCLEAR } from '@/lib/portfolio-totals';
import { closeDayOf, priceSources, priceStampOf } from '@/lib/price-as-of';
import type { ActionsBySymbol } from '@/lib/request-holding-actions';
import { dayWords } from '@/lib/track-record';
import { feeSoldOf } from '@/lib/true-return/account-sales';
import type { SoldShares } from '@/lib/true-return/sold-shares';
import { parcelsOf, trueReturnIn, type Parcels, type ReturnCurrency, type ReturnLeftOut, type ReturnMarket, type TrueReturn } from '@/lib/true-return/true-return';
import type { PortfolioHolding } from '@/types/scanner';

type Tone = 'up' | 'down' | 'flat';

export interface HeldAndSold {
  label: string;
  /** Null when there is no figure; `lines` then says why. */
  figure: { value: string; tone: Tone; money: Array<{ figure: string; tone: Tone; words: string }> } | null;
  /** One sentence each. */
  lines: string[];
  /** What is left out, then where the figures are from and their day. */
  facts: string[];
}

interface Input {
  holdings: PortfolioHolding[];
  /** Null when the sales could not all be read. */
  sold: SoldShares | null;
  /** Null when the index figures could not be read. */
  market: (ReturnMarket & { rates?: DailyRates | null }) | null;
  actions: ActionsBySymbol | null;
  /** The currency the reader's one total is in. It decides only for a book in both dollars. */
  base: string | null;
  now?: Date;
}

const BOTH = 'Return, held and sold';

/** A book in one of the two dollars is given in it, as its worth is. One in both is given in the reader's own. */
export function currencyFor({ parcels }: Parcels, base: string | null): { currency: ReturnCurrency; both: boolean } | null {
  const usd = parcels.some(({ currency }) => currency === 'USD');
  const aud = parcels.some(({ currency }) => currency === 'AUD');
  if (usd && aud) return { currency: base === 'USD' ? 'USD' : 'AUD', both: true };
  return usd || aud ? { currency: usd ? 'USD' : 'AUD', both: false } : null;
}

/** Why something is not in the figure, as the end of a sentence. */
export const reasons = (withDividends: boolean): Record<ReturnLeftOut['reason'], string> => ({
  unclear: SHARES_UNCLEAR,
  price: 'no price',
  checking: 'checking for a split',
  split: 'split not checked',
  cost: 'no cost saved',
  date: 'no purchase date',
  early: `bought before the ${withDividends ? 'fund' : 'index'} figures start`,
  currency: 'not in US or Australian dollars',
  record: 'which purchase it came from is not known',
  edited: 'the record no longer shows what those shares cost',
  day: 'no sale date',
  twice: 'may be a sale already counted',
});

interface Named {
  symbol: string;
  reason: ReturnLeftOut['reason'];
  partly: boolean;
}

function named(rows: Named[], why: Record<ReturnLeftOut['reason'], string>): string {
  const groups = new Map<string, { reason: Named['reason']; partly: boolean; names: string[] }>();
  for (const { symbol, reason, partly } of rows) {
    const key = `${reason} ${partly}`;
    const group = groups.get(key) ?? { reason, partly, names: [] };
    if (!group.names.includes(symbol)) group.names.push(symbol);
    groups.set(key, group);
  }
  return [...groups.values()].map(({ reason, partly, names }) => `${partly ? 'part of ' : ''}${nameList(names)} (${why[reason]})`).join('; ');
}

/**
 * Which sale a row is of. A sale of several purchases is several rows. A sale from this device's log has no number of
 * its own, so two of one share on one day are told as one.
 */
const saleKey = ({ symbol, soldOn, tradeNumber, fingerprint }: ReturnLeftOut) => (tradeNumber ? `n ${tradeNumber}` : fingerprint ? `f ${fingerprint}` : `${symbol} ${soldOn}`);
/** A row for shares sold. Only `day` has no day, and only a sale has that reason. */
const isSale = ({ soldOn, reason }: ReturnLeftOut) => soldOn !== null || reason === 'day';

/** Whether a holding, by its symbol, or a sale, by its key, has a purchase in the figure: what was read, less what the figure then left out. */
function inTheFigure(parcels: Parcels['parcels'], leftOut: ReturnLeftOut[]): (key: string) => boolean {
  const purchases = new Map<string, number>();
  const count = (key: string, by: number) => purchases.set(key, (purchases.get(key) ?? 0) + by);
  for (const parcel of parcels) count(parcel.soldOn ? saleKey({ ...parcel, reason: 'early' }) : parcel.symbol, 1);
  for (const row of leftOut) if (row.reason === 'early' || row.reason === 'currency') count(isSale(row) ? saleKey(row) : row.symbol, -1);
  return (key) => (purchases.get(key) ?? 0) > 0;
}

/** What is not in the figure: the holdings by name, and the sales by name with how many there are. */
function leftOutLines({ parcels }: Parcels, leftOut: ReturnLeftOut[], withDividends: boolean): string[] {
  const why = reasons(withDividends);
  const partly = inTheFigure(parcels, leftOut);

  const held = leftOut.filter((row) => !isSale(row)).map((row): Named => ({ symbol: row.symbol, reason: row.reason, partly: partly(row.symbol) }));
  const sales = new Map<string, Named>();
  for (const row of leftOut.filter(isSale)) {
    const key = saleKey(row);
    if (!sales.has(key)) sales.set(key, { symbol: row.symbol, reason: row.reason, partly: partly(key) });
  }
  const gone = [...sales.values()];
  const some = gone.some((sale) => sale.partly) ? ', in whole or in part' : '';
  return [
    ...(gone.length ? [`${gone.length} sale${gone.length === 1 ? '' : 's'} left out${some}: ${named(gone, why)}.`] : []),
    ...(held.length ? [`Shares you hold left out: ${named(held, why)}.`] : []),
  ];
}

/** Every day the prices are from: "Prices at the last close, Wed 23 Dec and Thu 24 Dec, Yahoo Finance." */
function priceLine(holdings: PortfolioHolding[], now: Date): string | null {
  if (holdings.length === 0) return null;
  const days = [...new Set(holdings.map((holding) => closeDayOf(priceStampOf(holding), now)))];
  const from = priceSources(holdings);
  const closes = days.filter((day): day is string => day !== null);
  return closes.length === days.length ? `Your shares: prices at the last close, ${nameList(closes)}, ${from}.` : `Your shares: the prices on this page, ${from}.`;
}

const toneOf = (value: number, level: number): Tone => (Math.abs(value) < level ? 'flat' : value > 0 ? 'up' : 'down');

export function heldAndSold({ holdings, sold, market, actions, base, now = new Date() }: Input): HeldAndSold {
  const none = (lines: string[], facts: string[] = []): HeldAndSold => ({ label: BOTH, figure: null, lines, facts });
  if (!sold) return none(['Your saved sales could not be read, so no return is given for held and sold shares together.']);
  if (!market) return none(['The index and exchange rates could not be read just now, so no return is given.']);
  if (holdings.some((holding) => holding.splitCheck === 'pending')) return none(['Your return waits while share splits are read.']);

  const book = parcelsOf(holdings, sold);
  const chosen = currencyFor(book, base);
  if (!chosen) {
    const other = book.parcels.map((parcel): ReturnLeftOut => ({ ...parcel, reason: 'currency' }));
    return none(['None of your purchases could be counted, so no return is given.'], leftOutLines(book, [...book.leftOut, ...other], false));
  }
  const { currency, both } = chosen;
  const rates = market.rates?.dates.length ? market.rates : null;
  if (both && !rates) return none(['The daily exchange rates could not be read just now, so no one return is given for US and Australian shares.']);
  const row = trueReturnIn(book, currency, market, actions, rates && { dates: rates.dates, closes: rates.audPerUsd });
  if (!row) {
    const read = book.parcels.every((parcel) => (parcel.currency !== 'USD' && parcel.currency !== 'AUD') || market.indices[parcel.currency]?.closes.length);
    if (!read) return none(['The index could not be read just now, so no return is given.']);
    const missed = book.parcels.map((parcel): ReturnLeftOut => ({ ...parcel, reason: parcel.currency === 'USD' || parcel.currency === 'AUD' ? 'early' : 'currency' }));
    return none(['None of your purchases could be counted, so no return is given.'], leftOutLines(book, [...book.leftOut, ...missed], false));
  }
  return said(row, book, { holdings, sold, rates: both ? rates : null, now });
}

function said(row: TrueReturn, book: Parcels, { holdings, sold, rates, now }: { holdings: PortfolioHolding[]; sold: SoldShares; rates: DailyRates | null; now: Date }): HeldAndSold {
  const { currency, held, total } = row;
  const hasHeld = held.cost > 0;
  const hasSold = row.sold.cost > 0;
  const money = (value: number) => signedMoneyNamed(value, currency);
  const part = (gain: number, words: string) => ({ figure: money(gain), tone: toneOf(gain, 0.005), words });
  // A name with shares still held and shares sold, both in the figure.
  const heldNames = new Set(book.parcels.filter((parcel) => !parcel.soldOn).map((parcel) => parcel.symbol));
  const partSold = hasHeld && hasSold && book.parcels.some((parcel) => parcel.soldOn && !parcel.atAverage && heldNames.has(parcel.symbol));
  // The holding there keeps its whole buying fee; here part of it went with the shares sold.
  const feeShared = hasHeld && hasSold && holdings.some((holding) => heldNames.has(holding.symbol) && feeSoldOf(holding, sold.feesSold) >= 0.005);
  const noSales = sold.parcels.length === 0 && sold.leftOut.length === 0;
  // A name held as two purchases, one of them left out, still has its price in the figure.
  const counted = inTheFigure(book.parcels, row.leftOut);
  const priced = holdings.filter((holding) => isPriced(holding) && counted(holding.symbol));
  return {
    // Named for what it counts: with no sale in it, it is not held and sold.
    label: hasHeld && hasSold ? BOTH : hasSold ? 'Return on shares you sold' : 'Return on shares you hold',
    figure: {
      value: formatSignedPercent(row.yoursPct),
      tone: toneOf(row.yoursPct, 0.05),
      money: [
        part(total.gain, `on ${moneyNamed(total.cost, currency)} paid`),
        ...(hasHeld && hasSold ? [part(held.gain, 'on shares you hold'), part(row.sold.gain, 'on shares you sold')] : []),
      ],
    },
    lines: [
      `Counted on all the money put in since ${dayWords(row.since)}, before tax.`,
      ...(noSales ? ['No sale is saved, so this is only the shares you hold.'] : []),
      `The same money in the ${row.indices.join(' and the ')} came to ${formatSignedPercent(row.indexPct)}.`,
      row.withDividends ? `Yours counts ${moneyNamed(total.dividends, currency)} of dividends.` : 'Dividends are on neither side, as they could not all be read.',
      ...(rates ? [`Of your return, ${money(total.currency)} is from the exchange rate moving.`] : []),
      // Two right figures for one holding can differ, so the reader is told why before they compare them.
      ...(partSold ? ['When you sell part of a holding, your oldest shares count as sold first here, while "Since you bought" uses the average price you paid, so the two can differ.'] : []),
      ...(feeShared ? ['When you sell part of a holding, part of its buying fee goes with the shares sold here, while "Since you bought" keeps all of it on the shares you hold, so the two can differ.'] : []),
      `It is not a yearly rate${hasSold ? ', and money from a sale that bought something else counts once for each purchase' : ''}.`,
    ],
    facts: [
      ...leftOutLines(book, row.leftOut, row.withDividends),
      ...[hasHeld ? priceLine(priced, now) : null].filter((line): line is string => line !== null),
      `Index figures: Yahoo Finance, to ${dayWords(row.indexDate)}.`,
      ...(rates ? [`Exchange rates: ${RATES_CREDIT.name}, to ${dayWords(rates.dates[rates.dates.length - 1]!)}, ${RATES_CREDIT.workedShort.charAt(0).toLowerCase()}${RATES_CREDIT.workedShort.slice(1)}.`] : []),
    ],
  };
}
