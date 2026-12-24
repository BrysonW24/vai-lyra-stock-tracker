/**
 * The check before a trade: what a buy or a sell would cost, how big it would make one name, and how near
 * the 12-month tax date is. One screen of facts at the moment of deciding, from sums Lyra already owns:
 * the cost model (edge/costs), the tax date (cgt) and the reader's own holdings.
 *
 * Why it exists: across 66,465 US households from 1991 to 1996, those who traded most earned 11.4% a year
 * while the market returned 17.9% (Barber and Odean, 2000). Pure, and it never says to buy or to sell.
 */
import { anniversaryOf, cgtStatusFor } from '@/lib/cgt';
import { computeTradeCost } from '@/lib/edge/costs';
import { currencyOf, hasCost, isPriced } from '@/lib/portfolio-totals';
import { changesMoney, tradeCurrency } from '@/lib/symbols';
import type { PortfolioHolding } from '@/types/scanner';

export interface TradeCheckInput {
  side: 'buy' | 'sell';
  symbol: string;
  shares: number;
  /** Per share, in the currency the name trades in. */
  price: number;
  holdings: PortfolioHolding[];
  /** The reader's own currency; costs are charged in it. */
  base: 'AUD' | 'USD';
  audPerUsd: number | null;
  /** YYYY-MM-DD where the reader is. */
  today: string;
  /** The most of the book one name may be (lib/size-limit). */
  limitPct: number;
}

export interface TradeCheck {
  currency: string;
  /** Shares times price, in the name's own currency. */
  amount: number;
  /** In the reader's currency: a buy counts buying and later selling, a sale only the selling. Null with no exchange rate to work it out. */
  cost: { amount: number; pct: number } | null;
  /** This name's share of the book after the trade. Null when the book cannot be valued in full. */
  share: { beforePct: number; afterPct: number; overLimit: boolean } | null;
  /** Selling only. */
  sale: SaleCheck | null;
}

export interface SaleCheck {
  held: number;
  moreThanHeld: boolean;
  /** On the shares being sold, before tax, in the name's own currency. Null without a cost saved. */
  gain: number | null;
  /** The gain or loss has the cost to sell taken off. False with no exchange rate to work that cost out. */
  afterCosts: boolean;
  /** The 12-month date for the tax discount. Null with no purchase date. `daysLeft` is 0 once it is past. */
  taxDate: { day: string; daysLeft: number; past: boolean } | null;
  /** The lots were bought on different days, so the date is only the earliest one's. */
  severalLots: boolean;
}

/** One unit of `from` in `to`; null when it cannot be known. */
function rateBetween(from: string, to: string, audPerUsd: number | null): number | null {
  if (from === to) return 1;
  if (!audPerUsd || !(audPerUsd > 0)) return null;
  if (from === 'USD' && to === 'AUD') return audPerUsd;
  if (from === 'AUD' && to === 'USD') return 1 / audPerUsd;
  return null;
}

export function checkTrade(input: TradeCheckInput): TradeCheck {
  const symbol = input.symbol.trim().toUpperCase();
  const lots = input.holdings.filter((holding) => holding.symbol.toUpperCase() === symbol);
  const currency = lots[0] ? currencyOf(lots[0]) : tradeCurrency(symbol);
  const amount = input.shares * input.price;
  const toBase = rateBetween(currency, input.base, input.audPerUsd);

  const costOf = (shares: number): TradeCheck['cost'] => {
    if (toBase === null) return null;
    const worked = computeTradeCost({ notional: shares * input.price * toBase, crossCurrency: changesMoney(currency, input.base) ?? false });
    // What was paid to buy the shares being sold is already in their cost, so a sale is charged one side.
    const sides = input.side === 'sell' ? 0.5 : 1;
    return { amount: Math.round(worked.roundTripCost * sides * 100) / 100, pct: worked.costPctOfNotional * sides };
  };
  // In the name's own currency, as its gain is.
  const costToSell = (shares: number) => {
    const worked = costOf(shares);
    return worked && toBase ? worked.amount / toBase : null;
  };

  return { currency, amount, cost: costOf(input.shares), share: shareAfter(input, lots, symbol, amount, toBase), sale: input.side === 'sell' ? saleOf(input, lots, costToSell) : null };
}

/** Shares held are valued at the price typed, so before and after differ only by the trade. */
function shareAfter(input: TradeCheckInput, lots: PortfolioHolding[], symbol: string, amount: number, toBase: number | null): TradeCheck['share'] {
  if (toBase === null) return null;
  let others = 0;
  for (const holding of input.holdings) {
    if (holding.symbol.toUpperCase() === symbol) continue;
    const rate = rateBetween(currencyOf(holding), input.base, input.audPerUsd);
    // One holding with no value or no rate would make every share of the book look bigger than it is.
    if (!isPriced(holding) || rate === null || holding.splitCheck) return null;
    others += holding.marketValue * rate;
  }
  if (lots.some((lot) => lot.splitCheck)) return null;
  const held = lots.reduce((sum, lot) => sum + lot.quantity, 0) * input.price * toBase;
  const after = Math.max(0, held + (input.side === 'buy' ? amount : -amount) * toBase);
  const pct = (part: number) => (part + others > 0 ? (part / (part + others)) * 100 : 0);
  const [beforePct, afterPct] = [pct(held), pct(after)];
  return { beforePct, afterPct, overLimit: input.side === 'buy' && afterPct > input.limitPct };
}

/** `costToSell` is in the name's own currency; null when it cannot be worked out. */
function saleOf({ shares, price, today }: TradeCheckInput, lots: PortfolioHolding[], costToSell: (shares: number) => number | null): SaleCheck {
  const held = lots.reduce((sum, lot) => sum + lot.quantity, 0);
  // Typed more than is held: the gain is on the shares held, so only the cost of selling those comes off it.
  const counted = Math.min(shares, held);
  const sellingCost = costToSell(counted);
  const known = held > 0 && lots.every((lot) => hasCost(lot) && !lot.splitCheck);
  const average = known ? lots.reduce((sum, lot) => sum + lot.averagePrice * lot.quantity + (lot.brokerageFee ?? 0), 0) / held : null;
  const days = [...new Set(lots.flatMap((lot) => (lot.purchaseDate ? [lot.purchaseDate.slice(0, 10)] : [])))].sort();
  const status = days[0] && lots.every((lot) => lot.purchaseDate) ? cgtStatusFor(days[0], today) : null;
  return {
    held,
    // A hair over, so 0.1 + 0.2 shares held can be sold as 0.3.
    moreThanHeld: shares > held + 1e-9,
    gain: average === null ? null : (price - average) * counted - (sellingCost ?? 0),
    afterCosts: sellingCost !== null,
    taxDate: status && days[0] ? { day: anniversaryOf(days[0]), daysLeft: Math.max(0, status.daysToAnniversary), past: status.state === 'eligible' } : null,
    severalLots: days.length > 1,
  };
}

/**
 * The address that opens the trade check on Portfolio for one name. The ticker sits after the #, which a
 * browser never sends, so no server log carries a name from a reader's book.
 */
export const tradeCheckHref = (symbol: string, side: TradeCheckInput['side'] = 'buy') => `/portfolio#check-${side}-${symbol.trim().toUpperCase()}`;

/** The trade an address asks to check, or null for any other address. */
export function askedTradeCheck(hash: string): { side: TradeCheckInput['side']; symbol: string } | null {
  const asked = /^#check-(buy|sell)-([A-Z0-9][A-Z0-9.-]{0,11})$/.exec(hash);
  return asked ? { side: asked[1] as TradeCheckInput['side'], symbol: asked[2] } : null;
}

const KEY = 'lyra.trade.planned-reason';

/** The reason written before the trade, kept on this device until the trade's journal takes it. */
export function plannedReason(symbol: string): string {
  try {
    const saved = JSON.parse(window.localStorage.getItem(KEY) ?? '{}') as Record<string, unknown>;
    const reason = saved?.[symbol.trim().toUpperCase()];
    return typeof reason === 'string' ? reason : '';
  } catch {
    return '';
  }
}

/** Save, or with an empty reason remove. False when the browser would not store it. */
export function savePlannedReason(symbol: string, reason: string): boolean {
  try {
    const saved = JSON.parse(window.localStorage.getItem(KEY) ?? '{}') as Record<string, unknown>;
    const next: Record<string, unknown> = saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {};
    const name = symbol.trim().toUpperCase();
    if (!name) return false;
    if (reason.trim()) next[name] = reason;
    else delete next[name];
    window.localStorage.setItem(KEY, JSON.stringify(next));
    return true;
  } catch {
    return false;
  }
}
