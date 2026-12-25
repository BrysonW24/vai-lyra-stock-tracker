/**
 * What each sale in this device's trade log sold: which shares, what they cost, what they brought in, and whether
 * they had been held for twelve months. Pure, and it changes nothing that is saved.
 *
 * The log keeps a sale as shares, price, fee and day, with the holding as it stood before and after. The holding
 * keeps one average price and its first purchase day, so on its own it cannot say what a sale's shares cost once
 * there are two purchases. Here the log is followed purchase by purchase, and a sale comes off the oldest first,
 * the same rule a broker file is read by (portfolio-import/parse.ts).
 *
 * The purchases left over are given too (`kept`). The saved holding has one average price, so a sale taken off the
 * oldest purchase, beside what is left at the average, would not add up to what was paid.
 *
 * Where the record cannot say, the sale is named with the reason and no figure is made up for it.
 */
import { anniversaryOf, cgtStatusFor } from '@/lib/cgt';
import { holdingSplit, inNewShares, knownSplits, type SplitActions } from '@/lib/holding-splits';
import { localDayIso } from '@/lib/local-day';
import type { LocalHolding } from '@/lib/local-portfolio';
import { sameHolding, type LocalTradeLog } from '@/lib/local-trades';
import type { FeeSold } from '@/lib/true-return/account-sales';
import type { Repeat } from '@/lib/true-return/one-sale-once';
import { tradeCurrency } from '@/lib/symbols';

/** Which sale it was. Only a sale read from a broker's file has these; the device's own log keeps an id for each. */
export interface SaleIdentity {
  /** The broker's own number for the whole sale, "broker:number". Only from a file that gives one, by a broker Lyra knows. */
  tradeNumber?: string;
  /** Which sale it is (`saleFingerprints`). The pieces of one sale share it. */
  fingerprint?: string;
}

/** Shares bought on one day and sold on one day. */
export interface SoldParcel extends SaleIdentity {
  symbol: string;
  /** What it was bought and sold in: USD, AUD, or another code. */
  currency: string;
  /** Shares as counted on the day of the sale. */
  shares: number;
  /** The same shares after any split since, which is how the dividend record counts them. */
  sharesToday: number;
  boughtOn: string;
  /** Paid for them, with their part of the purchase fees. */
  cost: number;
  soldOn: string;
  /** Brought in by them, less their part of the sale fee. */
  worth: number;
  /** Costed at the holding's average and dated from its first purchase, not taken off the oldest purchase: a sale recorded in Ask to an account. */
  atAverage?: boolean;
  tax: SoldTax;
}

/** Dates only: whether a gain is taxed, and how, is for the reader and their accountant. */
export interface SoldTax {
  /** Twelve months after the purchase. Capital gains tax counts 12 months held from the day after this (the discount until 30 June 2027, indexation from 1 July 2027). */
  twelveMonthsOn: string;
  /** Sold after that day. */
  heldOverTwelveMonths: boolean;
  /** The Australian tax year the sale falls in, July to June: "2026-27". */
  taxYear: string;
}

/**
 * Why a sale has no figures: `record` the log does not show the shares being bought
 * by the day of the sale, `date` it shows them with no
 * purchase day, `cost` with no price paid, `edited` the holding was changed after the sale,
 * so its cost no longer says what was paid for the shares kept, `checking` splits are still being read, `split` they could not be read,
 * or the share count cannot be told across one, `day` the record does not say when the sale was, `twice` it may be a
 * sale that is counted already, from another record (`one-sale-once.ts`).
 */
export type SoldLeftOutReason = 'record' | 'date' | 'cost' | 'edited' | 'checking' | 'split' | 'day' | 'twice';

export interface SoldLeftOut extends SaleIdentity {
  symbol: string;
  currency: string;
  /** Null only with the reason `day`. */
  soldOn: string | null;
  shares: number;
  /** What they brought in, less their part of the sale fee, where a broker's file says. */
  worth?: number;
  reason: SoldLeftOutReason;
}

/** Shares still held from one purchase, as they were bought: before any split since. */
export interface KeptLot {
  /** Null when no purchase day is saved. */
  boughtOn: string | null;
  shares: number;
  /** Paid for them, fees included. Zero when no price was saved. */
  cost: number;
}

export interface SoldShares {
  /** Oldest sale first. */
  parcels: SoldParcel[];
  leftOut: SoldLeftOut[];
  /**
   * What is held now of each share in the log, purchase by purchase; the shares always add up to the holding. A
   * holding the log no longer describes is one lot, with no day when its saved day is known to be another purchase's.
   */
  kept: Record<string, KeptLot[]>;
  /** For an account, by the holding's row: the part of its buying fee counted with the shares sold (account-sales.ts). */
  feesSold?: Record<string, FeeSold>;
}

interface Lot {
  boughtOn: string | null;
  /** Logged as a purchase with no day given: it was bought by the day it was logged, and nothing says when. */
  dayNotGiven?: boolean;
  shares: number;
  price: number;
  /** The day the shares were last known to be counted right, when the holding or a trade says so. */
  countedOn?: string;
  /** The fees still belonging to the shares left in this lot. */
  fee: number;
}

const TINY = 1e-9;

/** "2026-27" for a day from 1 July 2026 to 30 June 2027. */
export function taxYearOf(day: string): string {
  const [year, month] = day.split('-').map(Number);
  const start = month >= 7 ? year : year - 1;
  return `${start}-${String((start + 1) % 100).padStart(2, '0')}`;
}

export function soldTax(boughtOn: string, soldOn: string): SoldTax {
  return {
    twelveMonthsOn: anniversaryOf(boughtOn),
    heldOverTwelveMonths: cgtStatusFor(boughtOn, soldOn)?.state === 'eligible',
    taxYear: taxYearOf(soldOn),
  };
}

/**
 * The purchases behind a holding the log did not see being built, or that the reader has edited since. It has one
 * price and one day. The day is its FIRST purchase, which may be sold by now or be only one of several. So when the
 * shares left are known to be from another day no day is given: they would read as held for longer than they were.
 * A day the reader changed since the last trade (`left`) is their own word for it, and stands.
 */
function openingLots(holding: LocalHolding | null, lots: Lot[] | null, left: LocalHolding | null | undefined, daysBought: Array<string | null>): Lot[] {
  if (!holding) return [];
  const saved = holding.purchaseDate || null;
  const daysLeft = lots ? [...new Set(lots.map((lot) => lot.boughtOn))] : daysBought;
  const sameDaySaved = !left || (left.purchaseDate || null) === saved;
  const another = daysLeft.length > 1 && lots ? true : sameDaySaved && daysLeft.some((day) => day !== saved);
  return [{ boughtOn: another ? null : saved, shares: holding.quantity, price: holding.averageBuyPrice, fee: holding.brokerageFee ?? 0, ...(holding.countedOn ? { countedOn: holding.countedOn } : {}) }];
}

/** Shares held with no day saved were there before the ones logged with a day, so they count as the oldest. */
const oldestFirst = (a: Lot, b: Lot) => (a.boughtOn ?? '').localeCompare(b.boughtOn ?? '');

const paidFor = (lots: Lot[]) => lots.reduce((sum, lot) => sum + lot.shares * lot.price + lot.fee, 0);

/** The holding costs what the purchases left in it cost. It stops doing so once part of it is sold: see `kept`. */
function costsTheSame(lots: Lot[], holding: LocalHolding): boolean {
  const paid = paidFor(lots);
  const saved = holding.quantity * holding.averageBuyPrice + (holding.brokerageFee ?? 0);
  return Math.abs(paid - saved) <= 1e-6 * Math.max(1, paid, saved);
}

/** The day a trade in the log was made: the day given, else the day it was logged. */
export const saleDay = (log: LocalTradeLog, zone?: string | null) => log.traded_on ?? localDayIso(new Date(log.created_at), zone);

export const oldestSaleFirst = (a: SoldParcel, b: SoldParcel) => a.soldOn.localeCompare(b.soldOn) || a.symbol.localeCompare(b.symbol) || a.boughtOn.localeCompare(b.boughtOn);

/**
 * `holdings` is what this device holds now. `splits` is each share's split record, null while it is still being
 * read; a share missing from it, or with null, could not be read. `today` is YYYY-MM-DD. `zone` is the reader's
 * own, for a sale saved without a day. A purchase saved without one has no purchase day: the day it was logged is not it.
 * `repeats` has the id of each sale a broker's file lists too: its shares still leave the holding, and it is not counted.
 */
export function soldShares(logs: LocalTradeLog[], holdings: LocalHolding[], splits: Record<string, SplitActions | null> | null, today: string, zone?: string | null, repeats?: ReadonlyMap<string, Repeat>): SoldShares {
  const out: SoldShares = { parcels: [], leftOut: [], kept: {} };
  const bySymbol = new Map<string, LocalTradeLog[]>();
  for (const log of logs) {
    if (log.status !== 'applied') continue;
    bySymbol.set(log.symbol, [...(bySymbol.get(log.symbol) ?? []), log]);
  }
  for (const [symbol, trades] of bySymbol) {
    // The order they were logged in, which is the order the saved holding went through.
    trades.sort((a, b) => a.created_at.localeCompare(b.created_at));
    // Null while the log cannot say what was held: entries from before it kept the holding beside each trade.
    let lots = null as Lot[] | null;
    /** What the last trade left the holding as. Undefined when the log does not say. */
    let left: LocalHolding | null | undefined;
    /** Sales out of the lots as they stand, held back until it is known that what is left still adds up. */
    let sold: SoldParcel[] = [];
    const daysBought: Array<string | null> = [];
    /** The holding is now `now`, not what the last trade left. Sales count only if the shares kept still cost what the lots say. */
    const settle = (now: LocalHolding | null) => {
      if (!now || (lots && (left === null || (left && costsTheSame(lots, left))))) out.parcels.push(...sold);
      else for (const { currency, soldOn, shares } of sold) out.leftOut.push({ symbol, currency, soldOn, shares, reason: 'edited' });
      sold = [];
    };
    /** Brings the lots in line with the holding as it stands. */
    const follow = (now: LocalHolding | null) => {
      // Nothing held is nothing left, whatever days the trades were given.
      if (now && lots && left !== undefined && sameHolding(left, now)) return;
      settle(now);
      lots = openingLots(now, lots, left, daysBought);
    };
    for (const log of trades) {
      const day = saleDay(log, zone);
      if (log.holding_before === undefined) lots = null;
      else follow(log.holding_before);
      const after = log.holding_after;
      const shares = Math.abs(log.quantity_delta);
      // The store counted the holding in today's shares before this trade changed it, so the lots are counted so too.
      if (log.split_factor && log.holding_before && lots) inNewCount(lots, log.holding_before.quantity, log.split_factor);
      if (log.counted_on) for (const lot of lots ?? []) lot.countedOn = log.counted_on;
      if (log.side !== 'sell') {
        const boughtOn = log.traded_on ?? null;
        daysBought.push(boughtOn);
        lots?.push({ boughtOn, ...(boughtOn ? {} : { dayNotGiven: true }), shares, price: log.fill_price, fee: log.fee ?? 0, ...(log.counted_on ? { countedOn: log.counted_on } : {}) });
        left = after;
        continue;
      }
      const sale: Sale = { symbol, day, shares, price: log.fill_price, fee: log.fee ?? 0, currency: tradeCurrency(symbol, log.currency) };
      const repeat = repeats?.get(log.id);
      if (repeat === 'perhaps') out.leftOut.push({ symbol, currency: sale.currency, soldOn: day, shares, reason: 'twice' });
      // A repeat is named above or by its file, so its other gaps are not listed.
      const leftOut = repeat ? [] : out.leftOut;
      if (lots && after && sharesBy(lots, day) < shares - TINY) {
        // Dated before some of the shares it sold. Which are kept cannot be told, so no part of the sale is costed.
        settle(after);
        leftOut.push({ symbol, currency: sale.currency, soldOn: day, shares, reason: 'record' });
        lots = null;
      } else if (lots && lots.length > 1 && lots.some((lot) => lot.dayNotGiven) && lots.reduce((sum, lot) => sum + lot.shares, 0) > shares + TINY) {
        // One of several purchases has no day, so which came first, and so which were sold, cannot be told.
        settle(after ?? null);
        leftOut.push({ symbol, currency: sale.currency, soldOn: day, shares, reason: 'date' });
        lots = null;
      } else {
        const parcels = takeSale(leftOut, sale, lots, splits, today);
        if (!repeat) sold.push(...parcels);
        if (lots) lots = lots.filter((lot) => lot.shares > TINY);
      }
      left = after;
    }
    const now = holdings.find((holding) => holding.symbol === symbol) ?? null;
    follow(now);
    out.parcels.push(...sold);
    if (now) out.kept[symbol] = (lots ?? []).map(({ boughtOn, shares, price, fee }: Lot) => ({ boughtOn, shares, cost: price > 0 ? shares * price + fee : 0 }));
  }
  out.parcels.sort(oldestSaleFirst);
  return out;
}

interface Sale {
  symbol: string;
  day: string;
  shares: number;
  price: number;
  fee: number;
  currency: string;
}

/** A share cannot be sold before it was bought, whatever order the two were typed in. */
const boughtBy = (lots: Lot[], day: string) => lots.filter((lot) => !lot.boughtOn || lot.boughtOn <= day);
const sharesBy = (lots: Lot[], day: string) => boughtBy(lots, day).reduce((sum, lot) => sum + lot.shares, 0);

/** The lots of a holding of `quantity` shares after a split: more shares at a lower price, the same money. They still add up to the holding, which is rounded. */
function inNewCount(lots: Lot[], quantity: number, factor: number): void {
  const now = inNewShares(quantity, 0, { state: 'before', factor, splits: [] }).quantity;
  const by = now / lots.reduce((sum, lot) => sum + lot.shares, 0);
  for (const lot of lots) {
    lot.shares *= by;
    lot.price /= by;
  }
}

/** Takes one sale off the oldest lots, which it reduces in place. What cannot be costed goes on `leftOut`. */
function takeSale(leftOut: SoldLeftOut[], sale: Sale, lots: Lot[] | null, splits: Record<string, SplitActions | null> | null, today: string): SoldParcel[] {
  const parcels: SoldParcel[] = [];
  let left = sale.shares;
  const leave = (shares: number, reason: SoldLeftOutReason) => leftOut.push({ symbol: sale.symbol, currency: sale.currency, soldOn: sale.day, shares, reason });
  const could = boughtBy(lots ?? [], sale.day).sort(oldestFirst);
  for (const lot of could) {
    if (left <= TINY) break;
    const taken = Math.min(lot.shares, left);
    const fee = lot.fee * (taken / lot.shares);
    const { boughtOn, price, countedOn } = lot;
    lot.fee -= fee;
    lot.shares -= taken;
    left -= taken;
    if (!boughtOn) leave(taken, 'date');
    else if (!(price > 0)) leave(taken, 'cost');
    else {
      const sharesToday = splits ? inTodaysShares(taken, { purchaseDate: boughtOn, averagePrice: price, countedOn }, sale.day, splits[sale.symbol], today) : 'checking';
      if (typeof sharesToday === 'string') leave(taken, sharesToday);
      else {
        parcels.push({
          symbol: sale.symbol,
          currency: sale.currency,
          shares: taken,
          sharesToday,
          boughtOn,
          cost: taken * price + fee,
          soldOn: sale.day,
          worth: taken * sale.price - sale.fee * (taken / sale.shares),
          tax: soldTax(boughtOn, sale.day),
        });
      }
    }
  }
  if (left > TINY) leave(left, 'record');
  return parcels;
}

/**
 * The shares sold, in today's shares. 'split' when a split between the purchase and the sale leaves the count in
 * doubt: unless the log says it counted the split (`split_factor`), a sale comes off the shares as first typed, so
 * the two may not be the same shares. A split since
 * the sale is read as it is for a share still held: the trade may have been typed in the new shares already.
 */
function inTodaysShares(shares: number, bought: { purchaseDate: string; averagePrice: number; countedOn?: string }, soldOn: string, record: SplitActions | null | undefined, today: string): number | 'split' {
  const known = knownSplits(record);
  if (!known) return 'split';
  const between = holdingSplit(bought, known, soldOn);
  if (between && between.state !== 'after') return 'split';
  const split = holdingSplit(bought, known, today);
  if (split?.state === 'unknown') return 'split';
  return split?.state === 'before' ? shares * split.factor : shares;
}
