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
import { costOf, currencyOf, hasCost, isPriced, noWorth } from '@/lib/portfolio-totals';
import type { ActionsBySymbol } from '@/lib/request-holding-actions';
import { feeSoldOf } from '@/lib/true-return/account-sales';
import type { SaleIdentity, SoldLeftOutReason, SoldShares } from '@/lib/true-return/sold-shares';
import type { PortfolioHolding } from '@/types/scanner';

export type ReturnCurrency = 'USD' | 'AUD';

/** Shares bought on one day, still held or sold on one day. Which sale it was is known only for one read from a broker's file. */
export interface Parcel extends SaleIdentity {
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
  /** Sold at the holding's average, not off its oldest purchase. */
  atAverage?: boolean;
}

export interface ReturnLeftOut extends SaleIdentity {
  symbol: string;
  currency: string;
  /** Null for shares still held, and for a sale with no day: its reason is `day`. */
  soldOn: string | null;
  /** `currency`: in neither US nor Australian dollars. */
  reason: LeftOutReason | SoldLeftOutReason | 'currency';
}

export interface Parcels {
  parcels: Parcel[];
  leftOut: ReturnLeftOut[];
}

/** Money, in the currency of the return it belongs to. */
export interface ReturnPart {
  /** Paid, fees included. */
  cost: number;
  /** Made on the price: what the shares are worth, or sold for, less what was paid. For shares bought in another currency, at the rate of the day it is worth or was sold. */
  price: number;
  /** Made by the exchange rate moving on the money paid. Zero for shares bought in the currency of the return. */
  currency: number;
  /** Dividends while held, before tax. Zero when they count on neither side. */
  dividends: number;
  /** `price`, `currency` and `dividends` together. */
  gain: number;
  /** What the same money, over the same days, made in the fund. */
  indexGain: number;
}

export interface TrueReturn {
  currency: ReturnCurrency;
  /** What the money is set against: funds when dividends count on both sides, else the bare indices. One for each currency counted. */
  indices: string[];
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
  /** The day of the latest index figure used, the earlier one when two indices end on different days. */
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
  if (!isPriced(holding)) return noWorth(holding);
  if (holding.splitCheck) return holding.splitCheck === 'pending' ? 'checking' : 'split';
  if (!hasCost(holding)) return 'cost';
  return holding.purchaseDate ? null : 'date';
}

const whichSale = ({ tradeNumber, fingerprint }: SaleIdentity): SaleIdentity => ({ ...(tradeNumber ? { tradeNumber } : {}), ...(fingerprint ? { fingerprint } : {}) });

/**
 * Everything bought: the holdings as they stand, and what has been sold. A holding built in this device's log is
 * counted purchase by purchase, each from its own day, so that what was sold and what is left add up to what was paid. A
 * holding in an account is counted without the part of its buying fee that went with shares sold from it, for the same reason.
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
    else out.parcels.push({ symbol: holding.symbol, currency, sharesToday: holding.quantity, boughtOn: holding.purchaseDate!, cost: costOf(holding) - feeSoldOf(holding, sold.feesSold), soldOn: null, worth: holding.marketValue });
  }
  for (const sale of sold.leftOut) out.leftOut.push({ symbol: sale.symbol, currency: sale.currency, soldOn: sale.soldOn, reason: sale.reason, ...whichSale(sale) });
  return out;
}

/**
 * Dividends the shares went ex on after the day they were bought, up to the day they were sold or `until`, the
 * fund's last day, whichever is first: past that day the fund has none to set against them. Each is at its own day's
 * rate. Shares bought on the ex-date do not get that dividend; shares sold on it do. Null when not known.
 */
function dividendsOf(parcel: Parcel, until: string, actions: ActionsBySymbol, rateOn: (day: string) => number): number | null {
  const known = actions[parcel.symbol];
  if (!known || (known.dividends.length > 0 && known.currency !== parcel.currency)) return null;
  const end = parcel.soldOn && parcel.soldOn < until ? parcel.soldOn : until;
  return known.dividends.reduce((sum, { exDate, amount }) => (exDate > parcel.boughtOn && exDate <= end ? sum + amount * parcel.sharesToday * rateOn(exDate) : sum), 0);
}

const nothing = (): ReturnPart => ({ cost: 0, price: 0, currency: 0, dividends: 0, gain: 0, indexGain: 0 });

const together = (a: ReturnPart, b: ReturnPart): ReturnPart => ({
  cost: a.cost + b.cost,
  price: a.price + b.price,
  currency: a.currency + b.currency,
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
  return best(mine, currency, market, actions, null);
}

/**
 * One return for the whole book, in US or Australian dollars. Shares bought in the other one are counted at the rate
 * of the day they were bought and the day they were sold, or the latest rate while held, so the move in the dollar is
 * in the figure and given as its own part. Each purchase is set against the fund of its own market, whose figures
 * move with the dollar too.
 *
 * `audPerUsd` is the daily rate, Australian dollars for one US dollar, oldest first. Null when it is needed and was
 * not read, or as `trueReturn` is null.
 */
export function trueReturnIn({ parcels, leftOut }: Parcels, currency: ReturnCurrency, market: ReturnMarket, actions: ActionsBySymbol | null, audPerUsd: IndexSeries | null): TrueReturn | null {
  const known = parcels.filter((parcel) => parcel.currency === 'USD' || parcel.currency === 'AUD');
  const other = parcels.filter((parcel) => !known.includes(parcel)).map((parcel): ReturnLeftOut => ({ symbol: parcel.symbol, currency: parcel.currency, soldOn: parcel.soldOn, reason: 'currency', ...whichSale(parcel) }));
  if (!audPerUsd?.closes.length && known.some((parcel) => parcel.currency !== currency)) return null;
  const rates = audPerUsd && currency === 'USD' ? { dates: audPerUsd.dates, closes: audPerUsd.closes.map((rate) => 1 / rate) } : audPerUsd;
  return best({ parcels: known, leftOut: [...leftOut, ...other] }, currency, market, actions, rates);
}

/** The same, in Australian dollars. */
export function trueReturnInAud(book: Parcels, market: ReturnMarket, actions: ActionsBySymbol | null, audPerUsd: IndexSeries | null): TrueReturn | null {
  return trueReturnIn(book, 'AUD', market, actions, audPerUsd);
}

/** With dividends on both sides where they are known for every share counted, else on neither. */
function best(book: Parcels, currency: ReturnCurrency, market: ReturnMarket, actions: ActionsBySymbol | null, rates: IndexSeries | null): TrueReturn | null {
  return (market.funds && actions && against(book, currency, market.funds, actions, rates)) || against(book, currency, market.indices, null, rates);
}

function against({ parcels, leftOut }: Parcels, currency: ReturnCurrency, figures: ByCurrency, actions: ActionsBySymbol | null, rates: IndexSeries | null): TrueReturn | null {
  const held = nothing();
  const sold = nothing();
  const counted: Parcel[] = [];
  const missing = [...leftOut];
  const used = new Map<ReturnCurrency, IndexSeries>();
  for (const parcel of parcels) {
    const { symbol, cost, worth, boughtOn, soldOn } = parcel;
    const own = parcel.currency as ReturnCurrency;
    const series = figures[own];
    if (!series?.closes.length) return null;
    const rateOn = (day: string) => (own === currency ? 1 : closeOn(rates!, day));
    const start = closeOn(series, boughtOn);
    const rateThen = rateOn(boughtOn);
    if (start === null || rateThen === null) {
      missing.push({ symbol, currency: own, soldOn, reason: 'early', ...whichSale(parcel) });
      continue;
    }
    const indexDate = series.dates[series.dates.length - 1]!;
    // The rate reaches back to the purchase, so it reaches every later day too.
    const rateNow = soldOn ? rateOn(soldOn)! : own === currency ? 1 : rates!.closes[rates!.closes.length - 1]!;
    const dividends = actions ? dividendsOf(parcel, indexDate, actions, (day) => rateOn(day)!) : 0;
    if (dividends === null) return null;
    const part = soldOn ? sold : held;
    part.cost += cost * rateThen;
    part.price += (worth - cost) * rateNow;
    part.currency += cost * (rateNow - rateThen);
    part.dividends += dividends;
    part.gain += worth * rateNow - cost * rateThen + dividends;
    part.indexGain += cost * ((closeOn(series, soldOn ?? indexDate)! / start) * rateNow - rateThen);
    counted.push(parcel);
    used.set(own, series);
  }
  if (!counted.length) return null;
  const total = together(held, sold);
  const yoursPct = (total.gain / total.cost) * 100;
  const indexPct = (total.indexGain / total.cost) * 100;
  return {
    currency,
    indices: [...used.keys()].map((own) => (actions ? FUND[own].name : INDEX_NAME[own])),
    held,
    sold,
    total,
    yoursPct,
    indexPct,
    gapPts: yoursPct - indexPct,
    withDividends: actions !== null,
    since: counted.reduce((first, { boughtOn }) => (boughtOn < first ? boughtOn : first), counted[0]!.boughtOn),
    indexDate: [...used.values()].map(({ dates }) => dates[dates.length - 1]!).sort()[0]!,
    counted: [...new Set(counted.map(({ symbol }) => symbol))],
    leftOut: missing,
  };
}
