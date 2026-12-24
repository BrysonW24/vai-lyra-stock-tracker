/**
 * The return on all the money put in, sold shares included, against the same money in an index fund. Pure.
 *
 * `compareWithIndex` (lib/portfolio-frame.ts) counts the shares still held. This is the same rule carried one step:
 * each purchase's cost goes into the fund on the day it was bought, and comes out on the day it was sold. A purchase
 * still held comes out today. After a sale the money is cash on both sides and earns nothing on either. For holdings
 * with no trade in the device's log, the two functions give the same figures.
 *
 * It is a simple percent on all the money put in, not a yearly rate. Money from a sale that bought something else is
 * counted once for each purchase, on both sides alike.
 */
import { FUND, type IndexSeries, type LeftOutReason } from '@/lib/portfolio-frame';
import { costOf, currencyOf, hasCost, isPriced } from '@/lib/portfolio-totals';
import type { ActionsBySymbol } from '@/lib/request-holding-actions';
import type { SoldLeftOutReason, SoldShares } from '@/lib/true-return/sold-shares';
import type { PortfolioHolding } from '@/types/scanner';

export type ReturnCurrency = 'USD' | 'AUD';

/** Shares bought on one day, still held or sold on one day. */
export interface Parcel {
  symbol: string;
  currency: string;
  /** In today's shares, which is how the dividend record counts them. */
  sharesToday: number;
  boughtOn: string;
  cost: number;
  /** Null while still held. */
  soldOn: string | null;
  /** What they are worth now, or what the sale brought in after its fee. */
  worth: number;
}

export interface ReturnLeftOut {
  symbol: string;
  currency: string;
  /** Null for shares still held. */
  soldOn: string | null;
  reason: LeftOutReason | SoldLeftOutReason;
}

export interface Parcels {
  parcels: Parcel[];
  leftOut: ReturnLeftOut[];
}

/** Money, in the currency of the return it belongs to. */
export interface ReturnPart {
  /** Paid, fees included. */
  cost: number;
  /** Made on the price: what the shares are worth, or sold for, less what was paid. */
  price: number;
  /** Dividends while held, before tax. Zero when they count on neither side. */
  dividends: number;
  /** `price` and `dividends` together. */
  gain: number;
  /** What the same money, over the same days, made in the fund. */
  indexGain: number;
}

export interface TrueReturn {
  currency: ReturnCurrency;
  /** What the money is set against: a fund when dividends count on both sides, else the bare index. */
  index: string;
  held: ReturnPart;
  sold: ReturnPart;
  total: ReturnPart;
  yoursPct: number;
  indexPct: number;
  /** Yours less the index's, in points. */
  gapPts: number;
  /** Dividends count on both sides, or on neither: never on one. */
  withDividends: boolean;
  /** The earliest purchase day counted. */
  since: string;
  /** The day of the latest index figure used. */
  indexDate: string;
  /** Each name counted, once. */
  counted: string[];
  leftOut: ReturnLeftOut[];
}

type ByCurrency = Partial<Record<ReturnCurrency, IndexSeries | null>>;

export interface ReturnMarket {
  /** The bare indices: price only. */
  indices: ByCurrency;
  /** The funds, with dividends put back in. */
  funds?: ByCurrency;
}

const INDEX_NAME = { USD: 'S&P 500', AUD: 'ASX 200' } as const;

/** The close on that day, or the last one before it. Null when the series starts later. */
export function closeOn(series: IndexSeries, day: string): number | null {
  let found: number | null = null;
  for (let i = 0; i < series.dates.length && series.dates[i]! <= day; i++) found = series.closes[i]!;
  return found;
}

/** The first reason that holds, in the order `compareWithIndex` gives them. */
function whyNotHeld(holding: PortfolioHolding): LeftOutReason | null {
  if (!isPriced(holding)) return 'price';
  if (holding.splitCheck) return holding.splitCheck === 'pending' ? 'checking' : 'split';
  if (!hasCost(holding)) return 'cost';
  return holding.purchaseDate ? null : 'date';
}

/**
 * Everything bought: the holdings as they stand, and what has been sold. A holding built in this device's log is
 * counted purchase by purchase, each from its own day, so that what was sold and what is left add up to what was paid.
 */
export function parcelsOf(holdings: PortfolioHolding[], sold: SoldShares): Parcels {
  const out: Parcels = { parcels: [...sold.parcels], leftOut: [] };
  for (const holding of holdings) {
    const currency = currencyOf(holding);
    const reason = whyNotHeld(holding);
    const lots = sold.kept[holding.symbol];
    // The purchase day and the cost are each lot's own; a price or a split concerns the whole holding.
    if (lots && (!reason || reason === 'cost' || reason === 'date')) {
      const shares = lots.reduce((sum, lot) => sum + lot.shares, 0);
      for (const { boughtOn, shares: count, cost } of lots) {
        const part = count / shares;
        if (!(cost > 0) || !boughtOn) out.leftOut.push({ symbol: holding.symbol, currency, soldOn: null, reason: cost > 0 ? 'date' : 'cost' });
        else out.parcels.push({ symbol: holding.symbol, currency, sharesToday: holding.quantity * part, boughtOn, cost, soldOn: null, worth: holding.marketValue * part });
      }
    } else if (reason) out.leftOut.push({ symbol: holding.symbol, currency, soldOn: null, reason });
    else out.parcels.push({ symbol: holding.symbol, currency, sharesToday: holding.quantity, boughtOn: holding.purchaseDate!, cost: costOf(holding), soldOn: null, worth: holding.marketValue });
  }
  for (const { symbol, currency, soldOn, reason } of sold.leftOut) out.leftOut.push({ symbol, currency, soldOn, reason });
  return out;
}

/**
 * Dividends the shares went ex on after the day they were bought, up to the day they were sold or `until`, the
 * fund's last day, whichever is first: past that day the fund has none to set against them. Shares bought on the
 * ex-date do not get that dividend; shares sold on it do. Null when not known.
 */
function dividendsOf(parcel: Parcel, until: string, actions: ActionsBySymbol): number | null {
  const known = actions[parcel.symbol];
  if (!known || (known.dividends.length > 0 && known.currency !== parcel.currency)) return null;
  const end = parcel.soldOn && parcel.soldOn < until ? parcel.soldOn : until;
  return known.dividends.reduce((sum, { exDate, amount }) => (exDate > parcel.boughtOn && exDate <= end ? sum + amount * parcel.sharesToday : sum), 0);
}

const nothing = (): ReturnPart => ({ cost: 0, price: 0, dividends: 0, gain: 0, indexGain: 0 });

const together = (a: ReturnPart, b: ReturnPart): ReturnPart => ({
  cost: a.cost + b.cost,
  price: a.price + b.price,
  dividends: a.dividends + b.dividends,
  gain: a.gain + b.gain,
  indexGain: a.indexGain + b.indexGain,
});

/**
 * The return in one currency, on the shares bought in it, so no exchange rate enters. Null when nothing in that
 * currency can be counted, or its index was not read. When one counted share's dividends are not known, dividends
 * count on neither side.
 */
export function trueReturn({ parcels, leftOut }: Parcels, currency: ReturnCurrency, market: ReturnMarket, actions: ActionsBySymbol | null): TrueReturn | null {
  const mine: Parcels = { parcels: parcels.filter((parcel) => parcel.currency === currency), leftOut: leftOut.filter((row) => row.currency === currency) };
  const fund = market.funds?.[currency];
  return (fund && actions && against(mine, currency, fund, actions)) || against(mine, currency, market.indices[currency], null);
}

function against({ parcels, leftOut }: Parcels, currency: ReturnCurrency, series: IndexSeries | null | undefined, actions: ActionsBySymbol | null): TrueReturn | null {
  if (!series?.closes.length) return null;
  const indexDate = series.dates[series.dates.length - 1]!;
  const held = nothing();
  const sold = nothing();
  const counted: Parcel[] = [];
  const missing = [...leftOut];
  for (const parcel of parcels) {
    const { symbol, cost, worth, boughtOn, soldOn } = parcel;
    const start = closeOn(series, boughtOn);
    if (start === null) {
      missing.push({ symbol, currency, soldOn, reason: 'early' });
      continue;
    }
    const dividends = actions ? dividendsOf(parcel, indexDate, actions) : 0;
    if (dividends === null) return null;
    const part = soldOn ? sold : held;
    part.cost += cost;
    part.price += worth - cost;
    part.dividends += dividends;
    part.gain += worth - cost + dividends;
    part.indexGain += cost * (closeOn(series, soldOn ?? indexDate)! / start - 1);
    counted.push(parcel);
  }
  if (!counted.length) return null;
  const total = together(held, sold);
  const yoursPct = (total.gain / total.cost) * 100;
  const indexPct = (total.indexGain / total.cost) * 100;
  return {
    currency,
    index: actions ? FUND[currency].name : INDEX_NAME[currency],
    held,
    sold,
    total,
    yoursPct,
    indexPct,
    gapPts: yoursPct - indexPct,
    withDividends: actions !== null,
    since: counted.reduce((first, { boughtOn }) => (boughtOn < first ? boughtOn : first), counted[0]!.boughtOn),
    indexDate,
    counted: [...new Set(counted.map(({ symbol }) => symbol))],
    leftOut: missing,
  };
}
