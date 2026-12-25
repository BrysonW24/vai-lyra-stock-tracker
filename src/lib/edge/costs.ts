/**
 * Realistic transaction-cost model for a SMALL account.
 *
 * The paper engine's flat "0.05% commission + 0.1% slippage" understates the costs that
 * actually dominate a small-capital retail trader: a fixed per-trade commission floor (which
 * is a large % of a $300 position but trivial on a $30k one), the AUD-to-USD FX spread an
 * Australian user pays twice to hold a US ticker, and the wider slippage a thin small-cap
 * name fills at. This module models all four so the break-even move - the % a price must rise
 * just to cover the round trip - is honest for someone deciding whether $500 can win here.
 *
 * Pure, deterministic, no I/O. Research only - a cost estimate, not advice. Assumptions are
 * explicit and adjustable via CostModel; defaults reflect typical AU retail brokerage.
 */

export interface CostModel {
  /** Commission as % of notional, per side (entry and exit each charged). */
  commissionRatePct: number;
  /** Fixed commission floor per side, in the account's base currency. */
  minCommission: number;
  /** FX spread as % per conversion, charged on both legs when the trade currency differs from base. */
  fxSpreadPct: number;
  /** Reference slippage as % per fill for a deep-liquidity name; scaled up for thin ones. */
  baseSlippagePct: number;
}

/** Typical Australian retail brokerage holding a US-listed name. Adjustable per user. */
export const DEFAULT_COST_MODEL: CostModel = {
  commissionRatePct: 0.1,
  minCommission: 3,
  fxSpreadPct: 0.5,
  baseSlippagePct: 0.1,
};

/**
 * A realistic starting balance for a small-account practitioner. Replaces the $100,000 fantasy
 * balance the paper systems used to default to - a figure that flatters returns and teaches
 * position sizes a real user can never take. Used only when the user has no real cash on file.
 */
export const DEFAULT_PAPER_STARTING_CASH = 5000;

/** The amounts a pretend trade offers. Yen has no cents, so a hundred times the figure is the same sort of size. */
export const amountsIn = (currency: string): number[] => [500, 1000, 2000].map((amount) => (currency === 'JPY' ? amount * 100 : amount));

/**
 * Flat per-fill slippage the paper-bot fill simulator applies to the reference price (0.1%). Lives
 * here in the cost model (its former home, paper-trading.ts, was ~90% dead code and was removed in
 * the 2026-07-27 audit V13 cleanup). The liquidity-scaled `effectiveSlippagePct` above is the
 * richer estimate; this flat rate is what the bot's deterministic fill uses.
 */
export const PAPER_SLIPPAGE_RATE = 0.001;

const round2 = (n: number) => Math.round(n * 100) / 100;
const round4 = (n: number) => Math.round(n * 10000) / 10000;
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

/**
 * Slippage scales inversely with liquidity: a deep name (liquidity 100) fills near the
 * reference base, a thin small-cap (liquidity near 0) fills up to ~5x wider. `liquidity` is a
 * 0-100 depth score (the world-radar liquidity field). Missing/invalid liquidity is treated
 * as mid-book (60) rather than best-case, so the estimate stays conservative.
 */
export function effectiveSlippagePct(baseSlippagePct: number, liquidity0to100: number | undefined): number {
  const liquidity = Number.isFinite(liquidity0to100 as number) ? clamp(liquidity0to100 as number, 0, 100) : 60;
  const scarcity = (100 - liquidity) / 100; // 0 (deep) .. 1 (illiquid)
  return round4(Math.max(0, baseSlippagePct) * (1 + scarcity * 4));
}

/**
 * Commission for a single fill, floored. This is the cost that most distorts a small account:
 * a $3 floor is 0.6% of a $500 trade but 0.01% of a $30k one. Exposed on its own so the paper
 * fill simulator can charge a realistic per-side commission instead of a flat percentage.
 */
export function commissionFor(notional: number, model: CostModel = DEFAULT_COST_MODEL): number {
  const n = Math.max(0, Number.isFinite(notional) ? notional : 0);
  return round2(Math.max((n * model.commissionRatePct) / 100, model.minCommission));
}

/** What changing money costs on one side of a trade: 0 when the share is in the account's own currency. */
export function currencyCostFor(notional: number, changesMoney: boolean, model: CostModel = DEFAULT_COST_MODEL): number {
  const n = Math.max(0, Number.isFinite(notional) ? notional : 0);
  return changesMoney ? round2((n * model.fxSpreadPct) / 100) : 0;
}

export interface TradeCostInput {
  /** Position notional in base currency (shares * entry price). */
  notional: number;
  /** True when the ticker trades in a currency other than the account base (e.g. AUD account, US ticker). */
  crossCurrency?: boolean;
  /** 0-100 liquidity/depth score for the name. */
  liquidity?: number;
  model?: CostModel;
}

export interface TradeCost {
  notional: number;
  /** Round-trip commission (entry + exit), floored per side. */
  commission: number;
  /** Round-trip FX spread (both conversions), zero when not cross-currency. */
  fx: number;
  /** Round-trip slippage (both fills), liquidity-scaled. */
  slippage: number;
  /** Total friction to open and close the position. */
  roundTripCost: number;
  /** Round-trip cost as % of notional. */
  costPctOfNotional: number;
  /** The % the price must rise just to cover round-trip friction. Same magnitude as costPctOfNotional. */
  breakEvenMovePct: number;
  /** The liquidity-scaled per-fill slippage actually applied, for transparency. */
  effectiveSlippagePct: number;
}

/**
 * Round-trip cost of opening and closing a position. Exit notional is approximated by entry
 * notional (documented), which is conservative for a winner and slightly generous for a loser.
 */
export function computeTradeCost(input: TradeCostInput): TradeCost {
  const model = input.model ?? DEFAULT_COST_MODEL;
  const notional = Math.max(0, Number.isFinite(input.notional) ? input.notional : 0);

  const commissionPerSide = Math.max((notional * model.commissionRatePct) / 100, model.minCommission);
  const commission = round2(commissionPerSide * 2);

  const fxPerSide = input.crossCurrency ? (notional * model.fxSpreadPct) / 100 : 0;
  const fx = round2(fxPerSide * 2);

  const effSlip = effectiveSlippagePct(model.baseSlippagePct, input.liquidity);
  const slippage = round2(((notional * effSlip) / 100) * 2);

  const roundTripCost = round2(commission + fx + slippage);
  const costPctOfNotional = notional > 0 ? round2((roundTripCost / notional) * 100) : 0;

  return {
    notional: round2(notional),
    commission,
    fx,
    slippage,
    roundTripCost,
    costPctOfNotional,
    breakEvenMovePct: costPctOfNotional,
    effectiveSlippagePct: effSlip,
  };
}

export interface StopLossInput {
  entryPrice: number;
  /** Below the entry: a long trade. */
  stopPrice: number;
  crossCurrency?: boolean;
  liquidity?: number;
  model?: CostModel;
}

/**
 * What a trade loses if its stop is hit: the fall in price, plus the whole cost to buy and to sell. The one
 * sum every screen that states a loss at a stop reads, so no two can disagree.
 */
export function lossAtStop(shares: number, input: StopLossInput): { loss: number; cost: TradeCost } {
  const cost = computeTradeCost({ notional: shares * input.entryPrice, crossCurrency: input.crossCurrency, liquidity: input.liquidity, model: input.model });
  return { loss: round2(shares * (input.entryPrice - input.stopPrice) + cost.roundTripCost), cost };
}

/** Down to a step of a share. The hair over keeps a size that is exact on paper from losing a step to floating point. */
export const floorShares = (shares: number, step: number) => {
  const perShare = Math.round(1 / step);
  return Math.floor(Math.max(0, shares) * perShare + 1e-7) / perShare;
};

/**
 * The most shares whose loss at the stop, costs included, stays inside a risk limit; 0 when not even one step
 * fits. Costs are a share of the trade plus brokerage, which is a rate or a minimum fee, whichever is more, so
 * the limit has to hold for both. `most` is any other limit on the size (cash, the most in one name).
 */
export function sizeWithinRisk(riskDollars: number, input: StopLossInput, { most = Infinity, step = 1 }: { most?: number; step?: number } = {}): { exact: number; shares: number } {
  const distance = input.entryPrice - input.stopPrice;
  if (!(distance > 0) || !(riskDollars > 0)) return { exact: 0, shares: 0 };
  const model = input.model ?? DEFAULT_COST_MODEL;
  const slipAndFx = (2 * (effectiveSlippagePct(model.baseSlippagePct, input.liquidity) + (input.crossCurrency ? model.fxSpreadPct : 0))) / 100;
  const fitting = (limit: number) =>
    Math.max(0, Math.min(
      (limit - 2 * model.minCommission) / (distance + input.entryPrice * slipAndFx),
      limit / (distance + input.entryPrice * (slipAndFx + (2 * model.commissionRatePct) / 100)),
    ));
  const exact = fitting(riskDollars);
  const sized = (limit: number) => floorShares(Math.min(fitting(limit), most), step);
  const shares = sized(riskDollars);
  // Each part of the cost is rounded to the cent, which can carry a size that fits exactly a cent or two over.
  return { exact, shares: shares > 0 && lossAtStop(shares, input).loss > riskDollars ? sized(riskDollars - 0.03) : shares };
}
