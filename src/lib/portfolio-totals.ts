import { formatCurrency, formatPercent, toneClass } from '@/lib/format';
import type { PortfolioHolding } from '@/types/scanner';

/**
 * Book totals that survive real books: a holding with no price (NaN) is left out rather than
 * poisoning the sum, and currencies are never added together - there is no FX rate here.
 */
export function finiteSum(values: number[]): number {
  return values.reduce((sum, value) => sum + (Number.isFinite(value) ? value : 0), 0);
}

export interface CurrencyTotal {
  currency: string;
  value: number;
  /** Over the holdings with a cost saved only; NaN when none has one. */
  pnl: number;
  /** Fee-inclusive cost of the same holdings `pnl` covers. */
  cost: number;
}

const currencyOf = (holding: PortfolioHolding) => holding.currency ?? 'USD';
const costOf = (holding: PortfolioHolding) => holding.averagePrice * holding.quantity + (holding.brokerageFee ?? 0);

/** A holding with no price is left out of value AND cost: counting one side reads as a loss. */
export function isPriced(holding: PortfolioHolding): boolean {
  return Number.isFinite(holding.marketValue);
}

/** The words for a holding saved without what was paid for it. */
export const NO_COST = 'No cost saved';

/** Without a cost there is no gain: the whole value would read as one. */
export function hasCost(holding: Pick<PortfolioHolding, 'averagePrice'>): boolean {
  return holding.averagePrice > 0;
}

/** "1 holding has no cost saved: BHP - left out of gain.", or null. Value still counts them. */
export function noCostNote(holdings: PortfolioHolding[]): string | null {
  const names = holdings.filter((holding) => isPriced(holding) && !hasCost(holding)).map((holding) => holding.symbol);
  if (names.length === 0) return null;
  return `${names.length} holding${names.length === 1 ? ' has' : 's have'} no cost saved: ${names.join(', ')} - left out of gain.`;
}

/** A gain can be drawn: there is a cost, and the split read is not still out. */
const hasGain = (holding: PortfolioHolding) => hasCost(holding) && holding.splitCheck !== 'pending';

/** What stands where a total gain cannot be drawn. */
export function noGainWords(holdings: PortfolioHolding[]): string {
  return holdings.some((holding) => hasCost(holding) && holding.splitCheck === 'pending') ? 'Checking splits' : NO_COST;
}

/** A loss that may only be an unread split is not coloured as one. */
export const gainTone = (holding: PortfolioHolding): string => toneClass(holding.splitCheck ? 0 : holding.unrealisedPnl);

/** Goes after a holding's figure when its splits could not be read. */
export const splitCaveat = (holding: PortfolioHolding): string => (holding.splitCheck === 'failed' && Number.isFinite(holding.unrealisedPnl) ? ' (split unchecked)' : '');

/** Whether the book's weights rest on a share count not yet checked for splits. */
export function splitsUnchecked(holdings: PortfolioHolding[]): 'pending' | 'failed' | null {
  const unchecked = holdings.filter((holding) => holding.splitCheck && isPriced(holding));
  if (unchecked.some((holding) => holding.splitCheck === 'pending')) return 'pending';
  return unchecked.length > 0 ? 'failed' : null;
}

/** Every reason a figure is missing from, or doubtful in, the gain; null when there is none. */
export function gainNotes(holdings: PortfolioHolding[]): string | null {
  const named = (check: 'pending' | 'failed') =>
    holdings.filter((holding) => isPriced(holding) && holding.splitCheck === check).map((holding) => holding.symbol).join(', ');
  const pending = named('pending');
  const failed = named('failed');
  return [
    noCostNote(holdings),
    pending && `Checking share splits for ${pending}.`,
    failed && `Share splits could not be read for ${failed}: value, weights and gain may not account for a split.`,
  ].filter(Boolean).join(' ') || null;
}

export function totalsByCurrency(holdings: PortfolioHolding[]): CurrencyTotal[] {
  const groups = new Map<string, PortfolioHolding[]>();
  for (const holding of holdings.filter(isPriced)) {
    groups.set(currencyOf(holding), [...(groups.get(currencyOf(holding)) ?? []), holding]);
  }
  return [...groups].map(([currency, rows]) => {
    const costed = rows.filter(hasGain);
    return {
      currency,
      value: finiteSum(rows.map((row) => row.marketValue)),
      pnl: costed.length > 0 ? finiteSum(costed.map((row) => row.unrealisedPnl)) : Number.NaN,
      cost: finiteSum(costed.map(costOf)),
    };
  });
}

/** "1 holding not priced: BHP.AX", or null when everything has a price. */
export function unpricedNote(holdings: PortfolioHolding[]): string | null {
  const missing = holdings.filter((holding) => !isPriced(holding)).map((holding) => holding.symbol);
  if (missing.length === 0) return null;
  return `${missing.length} holding${missing.length === 1 ? '' : 's'} not priced: ${missing.join(', ')}`;
}

/** Exchange rates for one day: how many US dollars one unit of each currency buys. USD is always 1. */
export interface FxRates {
  /** The day the rates are from, as shown to the reader, e.g. "10 Dec". */
  asOf: string;
  usdPer: Record<string, number>;
}

function convert(amount: number, from: string, to: string, fx: FxRates | null): number | null {
  if (!fx) return from === to ? amount : null;
  const rate = (code: string) => (code === 'USD' ? 1 : fx.usdPer[code]);
  const a = rate(from);
  const b = rate(to);
  return a > 0 && b > 0 ? (amount * a) / b : null;
}

/** "0.6500 USD per AUD" style: one unit of the foreign currency in the book's currency. */
function rateWords(from: string, to: string, fx: FxRates): string {
  const one = convert(1, from, to, fx) as number;
  return `${one.toFixed(4)} ${to} per ${from}`;
}

/** The AUD/USD price from the market snapshot as rates, or null when there is none. */
export function fxFromAudUsd(audusd: number | null | undefined, asOf: string): FxRates | null {
  return typeof audusd === 'number' && Number.isFinite(audusd) && audusd > 0 ? { asOf, usdPer: { AUD: audusd } } : null;
}

export interface Book extends CurrencyTotal {
  pnlPct: number;
  /** The holdings the figures cover. */
  holdings: PortfolioHolding[];
  /** What the figures leave out, in plain words; null when they cover the whole book. */
  note: string | null;
  /** Worth of the holdings in `value` that have no cost saved, so are in no gain. */
  uncostedValue: number;
  /** What `pnl` leaves out or cannot vouch for; null when there is nothing to say. */
  gainNote: string | null;
  /** What to show when `pnl` is NaN. */
  noGain: string;
  /** `pnl` counts a holding whose splits could not be read. */
  doubted: boolean;
}

/**
 * One total for the surfaces that can only show one. It is in the preferred (cash) currency when the
 * book has anything in it, otherwise in the currency the holdings are actually in. With no `fx` no
 * exchange rate is applied: other currencies are named beside the total instead. With `fx`, every
 * currency it can convert is brought into the total at that rate and the note says which rate and
 * which day (board row 297); a currency it has no rate for is still named beside the total.
 */
<<<<<<< HEAD
/** One daily rate, in the shape /api/portfolio/frame and `fxRate` give it: `audPerUsd` on `session`. */
export interface BookRate {
  audPerUsd: number;
  /** The trading day of the rate, YYYY-MM-DD, shown beside every converted figure. */
  session: string;
}

/** What one unit of `from` is worth in `to` at this rate; null when the pair is not USD/AUD or the rate is unusable. */
export function rateBetween(from: string, to: string, rate: BookRate | null | undefined): number | null {
  if (!rate || !(rate.audPerUsd > 0)) return null;
  if (from === 'USD' && to === 'AUD') return rate.audPerUsd;
  if (from === 'AUD' && to === 'USD') return 1 / rate.audPerUsd;
  return null;
}

export function bookTotals(holdings: PortfolioHolding[], preferred = 'USD', cash = 0, rate?: BookRate | null): Book {
  const totals = totalsByCurrency(holdings);
  const currency =
    cash > 0 || totals.some((total) => total.currency === preferred) ? preferred : (totals[0]?.currency ?? preferred);
  const ownOnly = totals.find((total) => total.currency === currency) ?? { currency, value: 0, pnl: 0, cost: 0 };
  // With a usable daily rate every other currency is converted INTO the total and the rate and its day are
  // said; without one it stays beside the total, named, never added.
  let own = ownOnly;
  const converted: string[] = [];
  const others: string[] = [];
  for (const total of totals.filter((t) => t.currency !== currency)) {
    const factor = rateBetween(total.currency, currency, rate);
    if (factor === null) {
      others.push(`${formatCurrency(total.value, total.currency)} in ${total.currency} (no exchange rate applied)`);
      continue;
    }
    own = {
      currency,
      value: own.value + total.value * factor,
      pnl: Number.isNaN(total.pnl) ? own.pnl : (Number.isNaN(own.pnl) ? 0 : own.pnl) + total.pnl * factor,
      cost: own.cost + total.cost * factor,
    };
    converted.push(`${formatCurrency(total.value, total.currency)} converted at ${factor.toFixed(4)} ${currency} per ${total.currency}, rate of ${rate?.session}`);
  }
  const left = [...others, unpricedNote(holdings)].filter(Boolean);
  const factorOf = (holding: PortfolioHolding) => (currencyOf(holding) === currency ? 1 : rateBetween(currencyOf(holding), currency, rate));
  const covered = holdings.filter((holding) => isPriced(holding) && factorOf(holding) !== null);
=======
export function bookTotals(holdings: PortfolioHolding[], preferred = 'USD', cash = 0, fx: FxRates | null = null): Book {
  const totals = totalsByCurrency(holdings);
  const currency =
    cash > 0 || totals.some((total) => total.currency === preferred) ? preferred : (totals[0]?.currency ?? preferred);
  const base = totals.find((total) => total.currency === currency) ?? { currency, value: 0, pnl: 0, cost: 0 };
  const converted = fx ? totals.filter((total) => total.currency !== currency && convert(1, total.currency, currency, fx) !== null) : [];
  const into = (amount: number, from: string) => convert(amount, from, currency, fx) as number;
  const costedConverted = converted.filter((total) => Number.isFinite(total.pnl));
  const own: CurrencyTotal = {
    currency,
    value: base.value + finiteSum(converted.map((total) => into(total.value, total.currency))),
    cost: base.cost + finiteSum(converted.map((total) => into(total.cost, total.currency))),
    pnl:
      Number.isFinite(base.pnl) || costedConverted.length > 0
        ? (Number.isFinite(base.pnl) ? base.pnl : 0) + finiteSum(costedConverted.map((total) => into(total.pnl, total.currency)))
        : Number.NaN,
  };
  const others = totals
    .filter((total) => total.currency !== currency && !converted.includes(total))
    .map((total) => `${formatCurrency(total.value, total.currency)} in ${total.currency} (no exchange rate applied)`);
  const usedRates = converted.map((total) => rateWords(total.currency, currency, fx as FxRates));
  const left = [...others, unpricedNote(holdings)].filter(Boolean);
  const coveredCurrencies = new Set([currency, ...converted.map((total) => total.currency)]);
  const covered = holdings.filter((holding) => isPriced(holding) && coveredCurrencies.has(currencyOf(holding)));
  const uncosted = covered.filter((holding) => !hasGain(holding));
  const inNote = usedRates.length > 0 ? `Includes ${converted.map((total) => formatCurrency(total.value, total.currency)).join(' and ')} converted at ${usedRates.join(', ')} (${(fx as FxRates).asOf}).` : null;
>>>>>>> origin/main
  return {
    ...own,
    pnlPct: own.cost > 0 ? (own.pnl / own.cost) * 100 : Number.NaN,
    holdings: covered,
<<<<<<< HEAD
    uncostedValue: finiteSum(covered.filter((holding) => !hasGain(holding)).map((holding) => holding.marketValue * (factorOf(holding) ?? 1))),
    gainNote: gainNotes(covered),
    noGain: noGainWords(covered),
    doubted: covered.some((holding) => holding.splitCheck === 'failed' && hasCost(holding)),
    note: [converted.length > 0 ? `Includes ${converted.join('; ')}.` : null, left.length > 0 ? `Not in this total: ${left.join('; ')}` : null].filter(Boolean).join(' ') || null,
=======
    uncostedValue: finiteSum(uncosted.map((holding) => into(holding.marketValue, currencyOf(holding)) ?? holding.marketValue)),
    gainNote: gainNotes(covered),
    noGain: noGainWords(covered),
    doubted: covered.some((holding) => holding.splitCheck === 'failed' && hasCost(holding)),
    note: [inNote, left.length > 0 ? `Not in this total: ${left.join('; ')}` : null].filter(Boolean).join(' ') || null,
>>>>>>> origin/main
  };
}

/** One lookup's price and the close before it, so the two always belong to the same read. */
export interface DayQuote {
  price?: number | null;
  previousClose?: number | null;
}

export interface CurrencyDayChange {
  currency: string;
  /** Money gained or lost over the day, in `currency`. */
  change: number;
  /** `change` against what the same holdings were worth at the prior close. */
  changePct: number;
  /** The holdings the two figures cover. */
  symbols: string[];
}

export interface DayChange {
  /** One entry per currency with at least one usable holding. Never added together. */
  totals: CurrencyDayChange[];
  /** Holdings without both a price and a prior close. */
  leftOut: string[];
}

const usable = (value: number | null | undefined): value is number => typeof value === 'number' && Number.isFinite(value) && value > 0;

/**
 * The book's move over the latest session, per currency. A holding missing either figure is named in
 * `leftOut` rather than counted as unmoved; with none usable there is no total at all.
 */
export function dayChangeByCurrency(holdings: PortfolioHolding[], quotes: Record<string, DayQuote | undefined>): DayChange {
  const groups = new Map<string, { now: number; before: number; symbols: string[] }>();
  const leftOut: string[] = [];
  for (const holding of holdings) {
    const { price, previousClose } = quotes[holding.symbol] ?? {};
    if (!usable(price) || !usable(previousClose) || !usable(holding.quantity)) {
      leftOut.push(holding.symbol);
      continue;
    }
    const group = groups.get(currencyOf(holding)) ?? { now: 0, before: 0, symbols: [] };
    group.now += price * holding.quantity;
    group.before += previousClose * holding.quantity;
    group.symbols.push(holding.symbol);
    groups.set(currencyOf(holding), group);
  }
  return {
    totals: [...groups].map(([currency, { now, before, symbols }]) => ({
      currency,
      change: now - before,
      changePct: (now / before - 1) * 100,
      symbols,
    })),
    leftOut,
  };
}

/** Weight of each priced holding within its own currency; the worker's weight wins when set. */
export function withPortfolioWeights(holdings: PortfolioHolding[]): PortfolioHolding[] {
  const totals = new Map(totalsByCurrency(holdings).map((total) => [total.currency, total.value]));
  const mixed = totals.size > 1;
  return holdings.map((holding) => {
    const total = totals.get(holding.currency ?? 'USD') ?? 0;
    const computed = total > 0 ? (holding.marketValue / total) * 100 : Number.NaN;
    // With two currencies a weight "of the book" is not knowable without FX.
    if (mixed) return { ...holding, portfolioWeight: Number.NaN, currencyWeight: computed };
    return { ...holding, portfolioWeight: holding.portfolioWeight > 0 ? holding.portfolioWeight : computed, currencyWeight: undefined };
  });
}

/** The weight as shown: "40.0%", or "62.0% of USD" when two currencies are held, or "-". */
export function weightText(holding: Pick<PortfolioHolding, 'portfolioWeight' | 'currencyWeight' | 'currency'> & { splitCheck?: PortfolioHolding['splitCheck'] }): string {
  // A weight is a share of value, and value is not known until the split check is.
  if (holding.splitCheck) return holding.splitCheck === 'pending' ? 'Checking splits' : 'split unchecked';
  const own = holding.currencyWeight;
  return own !== undefined && Number.isFinite(own) ? `${formatPercent(own)} of ${holding.currency ?? 'USD'}` : formatPercent(holding.portfolioWeight);
}
