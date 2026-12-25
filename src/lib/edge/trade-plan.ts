/**
 * The trade plan - a deterministic, cost-aware, expectancy-aware sizing sketch at the moment
 * of decision, built for a SMALL account.
 *
 * Every ingredient already existed in Lyra but sat disconnected: position sizing lived on a
 * standalone calculator page, the cost model lived in the paper engine, and win rates were
 * shown without expectancy. This composes them against the user's REAL capital: it floors to
 * whole shares, tells a small account when an entry price is simply out of reach, nets the
 * expected value against realistic round-trip friction, and raises neutral flags where a
 * beginner would otherwise get hurt (oversizing, over-concentration, cost eating the edge,
 * negative expectancy, illiquid names, lottery-tier stages).
 *
 * Pure and deterministic. Research only: it describes sizing and cost math, and it never emits
 * a buy/sell instruction. A long entry is assumed (stop below entry); the plan degrades
 * gracefully when a stop, target, or outcome base rate is missing.
 */
import { computeExpectancy, type Expectancy, type ExpectancyInput } from './expectancy';
import { computeTradeCost, DEFAULT_COST_MODEL, floorShares, lossAtStop, sizeWithinRisk, type CostModel, type TradeCost } from './costs';
import { oneNameLimit } from '../size-limit';

export type TradePlanFlag =
  | 'stop-missing'
  | 'capital-too-small'
  | 'exceeds-account'
  | 'over-concentration'
  | 'cash-limited'
  | 'portfolio-heat-high'
  | 'theme-concentration'
  | 'cost-drag-high'
  | 'cost-exceeds-edge'
  | 'negative-expectancy'
  | 'illiquid-for-size'
  | 'wide-stop'
  | 'lottery-tier';

export interface TradePlanInput {
  symbol: string;
  entryPrice: number;
  stopPrice?: number;
  targetPrice?: number;
  /**
   * The whole account in its base currency: the cash plus what is already held (openPositionsValue).
   * Risk and the one-name limit are shares of it; what can be bought is capped by the cash, the
   * account less what is held, so the book is never more than 100% invested. Without
   * openPositionsValue the whole account is taken as cash.
   */
  accountSize: number;
  /** Risk budget per trade as % of the account (e.g. 1). */
  riskPercentPerTrade: number;
  /** Concentration cap as % of the account a single position may occupy (default 20). */
  maxPositionPct?: number;
  /** Floor sizing to whole shares (default true - most basic accounts cannot buy fractions). */
  wholeSharesOnly?: boolean;
  /** True when the ticker trades in a currency other than the account base. */
  crossCurrency?: boolean;
  /** 0-100 liquidity/depth score for the name. */
  liquidity?: number;
  /** Lifecycle stage - a 'concept' stage is flagged lottery-tier. */
  lifecycleStage?: string;
  /** Measured or illustrative base rates for expectancy. Null when there is no history. */
  outcome?: ExpectancyInput | null;
  /** Where the outcome base rate came from - drives the honesty label. */
  provenance?: 'measured' | 'illustrative';
  costModel?: CostModel;
  /** Value already deployed in OTHER open positions (excludes this name). Enables portfolio-heat. */
  openPositionsValue?: number;
  /** Value already deployed in the SAME theme/cohort as this name. Enables theme-concentration. */
  sameThemeValue?: number;
  /** Human label for the theme/cohort, used in the concentration note. */
  themeLabel?: string;
}

export interface TradePlan {
  symbol: string;
  entryPrice: number;
  stopPrice: number | null;
  targetPrice: number | null;
  riskPercentPerTrade: number;
  riskDollars: number;
  /** Stop distance as % below entry (null when no stop). */
  stopDistancePct: number | null;
  /** Ideal (fractional) share count before whole-share flooring. */
  rawShares: number;
  /** Actual shares the plan can take (whole when wholeSharesOnly). */
  shares: number;
  positionValue: number;
  positionPctOfAccount: number;
  /** Total account deployed after this position (open positions + this one) as % of account. Null when unknown. */
  portfolioHeatPct: number | null;
  /** Same-theme exposure after this position as % of account. Null when unknown. */
  themeExposurePct: number | null;
  /** The loss if the stop is hit, with the whole cost to buy and sell: never over riskDollars. Null with no stop, or no shares. */
  worstCaseLossDollars: number | null;
  /** Set only when the risk limit is why no share fits: what the smallest size (one share) would lose at the stop, costs included. */
  oneShareLossDollars: number | null;
  /** gainAtTargetDollars over worstCaseLossDollars, so costs are in both sides. Null without both, or when costs use up the target. */
  rMultipleToTarget: number | null;
  /** What is kept if the target is reached, after the cost to buy and sell. Null with no target above the entry, or no shares. */
  gainAtTargetDollars: number | null;
  /** The price at which a sale covers the cost to buy and sell. Null when no share fits. */
  costsCoveredPrice: number | null;
  /** The share of these trades that must win to break even, from the same two figures, costs included. Null when the ratio is. */
  breakEvenWinRatePct: number | null;
  cost: TradeCost;
  expectancy: Expectancy | null;
  /** Expected value per trade net of round-trip friction (null when no outcome). */
  expectancyNetPct: number | null;
  provenance: 'measured' | 'illustrative' | 'none';
  flags: TradePlanFlag[];
  notes: string[];
}

const round2 = (n: number) => Math.round(n * 100) / 100;
const clampPos = (n: number) => (Number.isFinite(n) && n > 0 ? n : 0);

const COST_DRAG_HIGH_PCT = 2; // round-trip friction above this is a serious drag on a small account
const WIDE_STOP_PCT = 25; // a stop this far below entry risks a large loss per share
const ILLIQUID_BELOW = 40; // liquidity score under this is thin for a retail fill
export const MAX_PORTFOLIO_HEAT_PCT = 80; // total account deployed above this leaves little dry powder / diversification
const MAX_THEME_EXPOSURE_PCT = 40; // same-theme exposure above this is a correlated concentration risk

/**
 * Build a full trade plan. Sizing is risk-first (the most shares whose loss at the stop, costs included,
 * stays inside the risk limit), then capped by the concentration limit and by available cash, then floored
 * to whole shares.
 */
export function buildTradePlan(input: TradePlanInput): TradePlan {
  const flags: TradePlanFlag[] = [];
  const notes: string[] = [];

  const entryPrice = clampPos(input.entryPrice);
  const accountSize = clampPos(input.accountSize);
  const riskPercent = Math.max(0, input.riskPercentPerTrade || 0);
  const maxPositionPct = oneNameLimit(input.maxPositionPct).pct;
  const wholeSharesOnly = input.wholeSharesOnly !== false;

  const riskDollars = round2((accountSize * riskPercent) / 100);
  const stopPrice = input.stopPrice && input.stopPrice > 0 && input.stopPrice < entryPrice ? input.stopPrice : null;
  const stopDistancePerShare = stopPrice ? entryPrice - stopPrice : 0;
  const stopDistancePct = stopPrice ? round2((stopDistancePerShare / entryPrice) * 100) : null;

  if (!stopPrice) {
    flags.push('stop-missing');
    notes.push('No stop below entry was provided, so risk-based sizing cannot be computed. Sizing falls back to the concentration cap.');
  }
  if (stopDistancePct !== null && stopDistancePct > WIDE_STOP_PCT) {
    flags.push('wide-stop');
    notes.push(`The stop is ${stopDistancePct}% below entry - a wide stop means each share risks a large move.`);
  }

  // Sizing: risk-first when a stop exists, otherwise the concentration cap governs.
  const costModel = input.costModel ?? DEFAULT_COST_MODEL;
  const stopTerms = stopPrice ? { entryPrice, stopPrice, crossCurrency: input.crossCurrency, liquidity: input.liquidity, model: costModel } : null;
  const sharesByRisk = stopTerms ? sizeWithinRisk(riskDollars, stopTerms).exact : Infinity;
  const sharesByConcentration = entryPrice > 0 ? (accountSize * maxPositionPct) / 100 / entryPrice : 0;
  // Only the cash buys: the account less what is already held.
  const cash = Math.max(0, accountSize - clampPos(input.openPositionsValue ?? 0));
  const sharesByCash = entryPrice > 0 ? cash / entryPrice : 0;
  const rawShares = Math.max(0, Math.min(sharesByRisk, sharesByConcentration, sharesByCash));
  // Part shares round down to the hundredth, so they never cost more than the cash.
  const step = wholeSharesOnly ? 1 : 0.01;
  const shares = stopTerms ? sizeWithinRisk(riskDollars, stopTerms, { most: rawShares, step }).shares : floorShares(rawShares, step);
  // Which limit holds the size. Cash binds only when it is tighter than both others; with nothing held the cash
  // is the whole account, so it never binds before the one-name limit.
  const cashBinds = sharesByCash < Math.min(sharesByRisk, sharesByConcentration);
  const capBinds = Number.isFinite(sharesByRisk) && sharesByConcentration < sharesByRisk && sharesByConcentration <= sharesByCash;

  // The risk limit, not the price, is why nothing fits: the cash and the one-name limit would both take a share.
  const riskLeavesNoRoom = shares <= 0 && stopTerms !== null && Math.min(sharesByConcentration, sharesByCash) >= step;
  const oneShareLossDollars = riskLeavesNoRoom && stopTerms ? lossAtStop(1, stopTerms).loss : null;
  if (shares <= 0) {
    flags.push('capital-too-small');
    notes.push(
      oneShareLossDollars !== null
        ? `No share fits: one share would lose ${oneShareLossDollars} if the stop is hit, counting the cost to buy and sell, and the risk limit is ${riskDollars}.`
        : `At a ${entryPrice} entry, ${maxPositionPct}% of a ${accountSize} account is under one whole share - this name is priced out of reach for this capital at this risk budget.`,
    );
  }
  if (!cashBinds && sharesByRisk < sharesByConcentration && Number.isFinite(sharesByRisk) && shares > 0 && Math.floor(sharesByConcentration) > shares) {
    notes.push('Risk-based sizing (not the concentration cap) is the binding limit here - the stop distance sets the size.');
  }
  if (capBinds && shares > 0) {
    flags.push('over-concentration');
    notes.push(`The risk budget would buy more than the ${maxPositionPct}% single-position cap allows; size is capped to protect against concentration.`);
  }

  if (cashBinds) {
    flags.push('cash-limited');
    notes.push('The cash (the account less what is already held) is the binding limit here, not the risk budget or the one-name cap.');
  }

  const positionValue = round2(shares * entryPrice);
  const positionPctOfAccount = accountSize > 0 ? round2((positionValue / accountSize) * 100) : 0;
  if (positionValue > cash && accountSize > 0) {
    flags.push('exceeds-account');
    notes.push('The position value exceeds the cash in the account - this would require leverage the plan does not assume.');
  }

  // Portfolio-level guards: a plan that is safe in isolation can still over-concentrate the book.
  // Total heat = capital already in other open positions + this one; theme heat = same-cohort exposure.
  const openPositionsValue = clampPos(input.openPositionsValue ?? 0);
  const portfolioHeatPct =
    accountSize > 0 && input.openPositionsValue !== undefined
      ? round2(((openPositionsValue + positionValue) / accountSize) * 100)
      : null;
  if (portfolioHeatPct !== null && portfolioHeatPct > MAX_PORTFOLIO_HEAT_PCT && positionValue > 0) {
    flags.push('portfolio-heat-high');
    notes.push(
      `Adding this position takes total deployed capital to ${portfolioHeatPct}% of the account (over ${MAX_PORTFOLIO_HEAT_PCT}%) - little dry powder is left and the book is under-diversified.`,
    );
  }

  const sameThemeValue = clampPos(input.sameThemeValue ?? 0);
  const themeExposurePct =
    accountSize > 0 && input.sameThemeValue !== undefined
      ? round2(((sameThemeValue + positionValue) / accountSize) * 100)
      : null;
  if (themeExposurePct !== null && themeExposurePct > MAX_THEME_EXPOSURE_PCT && positionValue > 0) {
    flags.push('theme-concentration');
    const theme = input.themeLabel ? `the ${input.themeLabel} theme` : 'this theme';
    notes.push(
      `Same-theme exposure would reach ${themeExposurePct}% of the account (over ${MAX_THEME_EXPOSURE_PCT}%). Correlated names in ${theme} tend to fall together, so this concentrates risk rather than spreading it.`,
    );
  }

  const cost = computeTradeCost({
    notional: positionValue,
    crossCurrency: input.crossCurrency,
    liquidity: input.liquidity,
    model: costModel,
  });
  const worstCaseLossDollars = stopTerms && shares > 0 ? lossAtStop(shares, stopTerms).loss : null;

  if (cost.breakEvenMovePct > COST_DRAG_HIGH_PCT && positionValue > 0) {
    flags.push('cost-drag-high');
    notes.push(`Round-trip friction is ${cost.breakEvenMovePct}% of the position - the price must rise that much just to break even before any profit.`);
  }
  if ((input.liquidity ?? 60) < ILLIQUID_BELOW) {
    flags.push('illiquid-for-size');
    notes.push('This name scores thin on liquidity - real fills can be worse than modelled and a stop can gap through.');
  }
  if (input.lifecycleStage === 'concept') {
    flags.push('lottery-tier');
    notes.push('This is a concept-stage name - highest upside but highest chance of going to zero. Treat as a lottery-tier position, not a core holding.');
  }

  // The gain side of the same plan, and the price that pays for the round trip. Money rounds to the cent,
  // a price under a dollar to four places, as the page prints it.
  const aboveEntry = input.targetPrice && input.targetPrice > entryPrice ? input.targetPrice : null;
  const gainAtTargetDollars = aboveEntry && shares > 0 ? round2(shares * (aboveEntry - entryPrice) - cost.roundTripCost) : null;
  // Reward to risk is those two money figures, one over the other, so it cannot disagree with them.
  const hasRatio = worstCaseLossDollars !== null && worstCaseLossDollars > 0 && gainAtTargetDollars !== null && gainAtTargetDollars > 0;
  const rMultipleToTarget = hasRatio ? round2(gainAtTargetDollars / worstCaseLossDollars) : null;
  const breakEvenWinRatePct = hasRatio ? round2((worstCaseLossDollars / (gainAtTargetDollars + worstCaseLossDollars)) * 100) : null;
  const coveredAt = shares > 0 ? entryPrice + cost.roundTripCost / shares : null;
  const costsCoveredPrice = coveredAt === null ? null : coveredAt >= 1 ? round2(coveredAt) : Math.round(coveredAt * 10_000) / 10_000;

  // Expectancy, net of friction.
  let expectancy: Expectancy | null = null;
  let expectancyNetPct: number | null = null;
  const provenance: TradePlan['provenance'] = input.outcome ? input.provenance ?? 'illustrative' : 'none';
  if (input.outcome) {
    expectancy = computeExpectancy(input.outcome);
    expectancyNetPct = round2(expectancy.expectedValuePct - cost.breakEvenMovePct);
    // A claim about the average outcome is made only from measured history, the same rule as the
    // figure: on illustrative rates there is no flag about the average, or about costs against it, and no note.
    if (expectancy.edge === 'negative') {
      if (provenance === 'measured') {
        flags.push('negative-expectancy');
        notes.push('On measured history the setup has negative expectancy before costs - the average outcome loses money.');
      }
    } else if (provenance === 'measured' && expectancy.edge === 'positive' && expectancyNetPct <= 0) {
      flags.push('cost-exceeds-edge');
      notes.push('The gross edge is positive but round-trip friction wipes it out - after costs there is nothing left for this account size.');
    }
  }

  return {
    symbol: input.symbol,
    entryPrice: round2(entryPrice),
    stopPrice,
    targetPrice: input.targetPrice ?? null,
    riskPercentPerTrade: riskPercent,
    riskDollars,
    stopDistancePct,
    rawShares: round2(rawShares),
    shares,
    positionValue,
    positionPctOfAccount,
    portfolioHeatPct,
    themeExposurePct,
    worstCaseLossDollars,
    oneShareLossDollars,
    rMultipleToTarget,
    gainAtTargetDollars,
    costsCoveredPrice,
    breakEvenWinRatePct,
    cost,
    expectancy,
    expectancyNetPct,
    provenance,
    flags,
    notes,
  };
}

/**
 * The plan as it may leave the engine: the expectancy figures only when they come from measured
 * history. Anything that hands the plan object itself on (the AI tool) passes it through this, so
 * an illustrative base rate never reaches a reader or a model as a number.
 */
export function withMeasuredExpectancyOnly(plan: TradePlan): TradePlan {
  if (plan.provenance === 'measured') return plan;
  return { ...plan, expectancy: null, expectancyNetPct: null };
}

/**
 * A plain-English, research-only rendering of a plan - used for the AI tool citation and the
 * copy-paste trade ticket. No advice verbs; every line is a computed fact. `pastSignals` is how past
 * signals like this one turned out, in words; it takes the place of an expectancy there is no figure for.
 */
export function renderTradePlanText(plan: TradePlan, pastSignals?: string): string {
  const lines: string[] = [];
  lines.push(`Trade plan sketch for ${plan.symbol} (research only, not advice):`);
  lines.push(`- Entry ${plan.entryPrice}${plan.stopPrice ? `, stop ${plan.stopPrice}` : ', no stop set'}${plan.targetPrice ? `, target ${plan.targetPrice}` : ''}.`);
  if (plan.shares > 0) {
    lines.push(`- Size: ${plan.shares} share(s) = ${plan.positionValue} (${plan.positionPctOfAccount}% of the account) at ${plan.riskPercentPerTrade}% risk.`);
  } else if (plan.oneShareLossDollars !== null) {
    lines.push('- Size: no share fits.');
    lines.push(`- One share would lose about ${plan.oneShareLossDollars} if the stop is hit, costs included, over the risk budget of ${plan.riskDollars}.`);
  } else {
    lines.push('- Size: below one whole share for this account and risk budget - this entry price is out of reach.');
  }
  if (plan.worstCaseLossDollars !== null) {
    lines.push(`- Worst case if the stop is hit: about ${plan.worstCaseLossDollars}, costs to buy and sell included (risk budget ${plan.riskDollars}).`);
  }
  if (plan.rMultipleToTarget !== null) {
    lines.push(`- Reward-to-risk to target: ${plan.rMultipleToTarget} to 1 after costs (needs a ${plan.breakEvenWinRatePct}% win rate to break even).`);
  } else if (plan.worstCaseLossDollars !== null && plan.gainAtTargetDollars !== null) {
    lines.push('- Reward-to-risk to target: none, because the cost to buy and sell uses up all this target makes.');
  }
  lines.push(`- Round-trip friction: ${plan.cost.roundTripCost} (${plan.cost.breakEvenMovePct}% of the position must be recovered before any profit).`);
  // A figure only from measured history, the same rule as the screen: an illustrative base rate
  // printed to the clipboard reads as a precise expected return Lyra has not earned.
  if (plan.expectancy && plan.provenance === 'measured') {
    lines.push(`- Expectancy (measured): ${plan.expectancy.expectedValuePct}% per trade gross, ${plan.expectancyNetPct}% net of friction.`);
  } else if (pastSignals) {
    lines.push(`- ${pastSignals}.`);
  } else {
    lines.push('- Expectancy: not enough history yet.');
  }
  if (plan.flags.length > 0) {
    lines.push(`- Flags: ${plan.flags.join(', ')}.`);
  }
  return lines.join('\n');
}
