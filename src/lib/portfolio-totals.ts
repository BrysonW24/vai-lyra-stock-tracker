import { formatSharePrice, formatPercent, toneClass } from '@/lib/format';
import { tradeCurrency } from '@/lib/symbols';
import type { PortfolioHolding } from '@/types/scanner';
import { currencyWord } from '@/lib/money-named';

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

/** The currency a holding is in: its own code, else its listing (.AX is AUD, a plain US symbol USD); any other name is 'unknown', a group of its own that is never added to dollars. */
export const currencyOf = (holding: { symbol?: string; currency?: string }) => tradeCurrency(holding.symbol ?? '', holding.currency);
/** What was paid for a holding, fees included: the same cost the book's gain is measured on. */
export const costOf = (holding: PortfolioHolding) => holding.averagePrice * holding.quantity + (holding.brokerageFee ?? 0);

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
  const names = uniqueNames(holdings.filter((holding) => isPriced(holding) && !hasCost(holding)));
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
    uniqueNames(holdings.filter((holding) => isPriced(holding) && holding.splitCheck === check)).join(', ');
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

/** On Home, explain only the amounts we actually had to leave out or keep separate. */
export function currencyNotSetLines(holdings: PortfolioHolding[], hasCash = true): string[] {
  const lines = hasCash ? ['Your cash is left out until then.'] : [];
  if (totalsByCurrency(holdings).length > 1) lines.push('Each currency in your book keeps its own total, and none is added to another.');
  return lines;
}

/** Each holding's name once, in the order first met: a name bought more than once is several rows. */
export const uniqueNames = (holdings: PortfolioHolding[]): string[] => [...new Set(holdings.map((holding) => holding.symbol))];

/** A holding with no value because its share count cannot be told across a split. */
export const splitUnresolved = (holding: PortfolioHolding): boolean => !isPriced(holding) && Boolean(holding.splitUnclear);

/** The reason beside a name left out for that, the same on every card: "Left out: AMD (share count unclear after a split)". */
export const SHARES_UNCLEAR = 'share count unclear after a split';

/** Why a holding has no value: its share count cannot be told across a split, or its price was not read. */
export const noWorth = (holding: PortfolioHolding): 'unclear' | 'price' => (splitUnresolved(holding) ? 'unclear' : 'price');

/**
 * What settles an unclear share count, one line per case. Without a purchase date Lyra cannot tell
 * whether a split came before or after the purchase, and the date is what tells it. With a date and
 * a price paid that fits neither side of the split, only the record itself can be corrected.
 */
export function splitUnclearFix(holdings: PortfolioHolding[], book: PortfolioHolding[] = holdings): { lines: string[]; needDate: string[] } {
  const unclear = holdings.filter((holding) => holding.splitUnclear);
  // A name bought more than once is several rows. Its form edits one row and saves in place of the
  // name's whole record, so it is never opened from here: that save would drop the other purchases.
  const lots = (symbol: string) => book.filter((holding) => holding.symbol === symbol).length;
  const severalLots = uniqueNames(unclear.filter((holding) => lots(holding.symbol) > 1));
  const single = unclear.filter((holding) => lots(holding.symbol) === 1);
  const needDate = uniqueNames(single.filter((holding) => !holding.purchaseDate));
  const dated = uniqueNames(single.filter((holding) => holding.purchaseDate));
  const lines: string[] = [];
  if (needDate.length) lines.push(`Add the date you bought ${needDate.join(', ')} so Lyra can check the split.`);
  if (dated.length) lines.push(`The price saved for ${dated.join(', ')} fits neither side of the split.`, "Save it again in today's shares and price.");
  if (severalLots.length) lines.push(`${severalLots.join(', ')} was bought more than once, so a date cannot be added to it here yet.`);
  return { lines, needDate };
}

/** Where a holding's purchase date is added. HandsOver tells the page which holding's form to open; the address never does. */
export const ADD_PURCHASE_DATE_HREF = '/holdings';

/** The one sentence every screen says about a holding whose share count cannot be told across a split, or null. */
export function splitUnclearNote(holdings: PortfolioHolding[]): string | null {
  const names = uniqueNames(holdings.filter((holding) => holding.splitUnclear));
  return names.length === 0 ? null : `Share count unclear after a split for ${names.join(', ')}. Left out of value, cost and gain`;
}

const notPricedNote = (holdings: PortfolioHolding[]): string | null => {
  const missing = uniqueNames(holdings.filter((holding) => !isPriced(holding) && !holding.splitUnclear));
  return missing.length === 0 ? null : `${missing.length} holding${missing.length === 1 ? '' : 's'} not priced: ${missing.join(', ')}`;
};

/** "1 holding not priced: BHP.AX" and/or the split sentence, or null when everything has a price. */
export function unpricedNote(holdings: PortfolioHolding[]): string | null {
  return [notPricedNote(holdings), splitUnclearNote(holdings)].filter(Boolean).join('. ') || null;
}

/** Exchange rates for one day: how many US dollars one unit of each currency buys. USD is always 1. */
export interface FxRates {
  /** The day the rates are from, as shown to the reader, e.g. "10 Dec", or "read 10 Dec" when only the read is known. */
  asOf: string;
  usdPer: Record<string, number>;
  /** Who published the rates and what was done to them, said beside the day wherever a total uses one. */
  source?: string;
}

/** An amount in another currency at the day's rate, or null when there is no rate for it. */
export function convert(amount: number, from: string, to: string, fx: FxRates | null): number | null {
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
  /** Every holding in the total with its value in the book's currency (converted at the day's rate when it is another one): what weights are shares of. */
  valued: Array<{ holding: PortfolioHolding; value: number }>;
  /** What the figures leave out, in plain words; null when they cover the whole book. */
  note: string | null;
  /** Every holding is in the total and no share count is in doubt. A note that only names the rate a currency was converted at leaves it true. */
  whole?: boolean;
  /** Worth of the holdings in `value` that have no cost saved, so are in no gain. */
  uncostedValue: number;
  /** What `pnl` leaves out or cannot vouch for; null when there is nothing to say. */
  gainNote: string | null;
  /** Set when a gain in another currency is in `pnl`: what a gain at one day's rate leaves out. */
  rateNote: string | null;
  /** What to show when `pnl` is NaN. */
  noGain: string;
  /** `pnl` counts a holding whose splits could not be read. */
  doubted: boolean;
}

/**
 * The cost is converted at the same day's rate as the value, not at the rate of the day each share was bought. So the
 * gain has the share price in it and none of what the exchange rate did in between, and the cost is not what was paid.
 */
export const GAIN_AT_TODAYS_RATE = "Your gain uses today's exchange rate for what you paid as well, so it leaves out what the rate itself has done since you bought.";

/**
 * One total for the surfaces that can only show one. It is in the preferred (cash) currency when the
 * book has anything in it, otherwise in the currency the holdings are actually in. With no `fx` no
 * exchange rate is applied: other currencies are named beside the total instead. With `fx`, every
 * currency it can convert is brought into the total at that rate and the note says which rate and
 * which day (board row 297); a currency it has no rate for is still named beside the total.
 */
export function bookTotals(holdings: PortfolioHolding[], preferred: string | null = 'USD', cash = 0, rates: FxRates | null = null): Book {
  const totals = totalsByCurrency(holdings);
  // A null `preferred` is a reader who saved no currency: nothing is converted into a currency they never chose
  // (each currency is named with its own total beside the first), none is guessed, and an empty book has none.
  const fx = preferred === null ? null : rates;
  const currency =
    preferred !== null && (cash > 0 || totals.some((total) => total.currency === preferred)) ? preferred : (totals[0]?.currency ?? preferred ?? '');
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
    .map((total) => `${formatSharePrice(total.value, total.currency)} in ${currencyWord(total.currency)} (no exchange rate applied)`);
  const usedRates = converted.map((total) => rateWords(total.currency, currency, fx as FxRates));
  const left = [...others, notPricedNote(holdings)].filter(Boolean);
  const unclear = splitUnclearNote(holdings);
  const coveredCurrencies = new Set([currency, ...converted.map((total) => total.currency)]);
  const covered = holdings.filter((holding) => isPriced(holding) && coveredCurrencies.has(currencyOf(holding)));
  // `holdings` stays the ones in the book's own currency: rankings and charts sort them by value, which
  // is only meaningful in one currency. The notes and the doubt flag cover everything in the total.
  const own_ = covered.filter((holding) => currencyOf(holding) === currency);
  const uncosted = covered.filter((holding) => !hasGain(holding));
  const inNote = usedRates.length > 0 ? `Includes ${converted.map((total) => formatSharePrice(total.value, total.currency)).join(' and ')} converted at ${usedRates.join(', ')} (${[(fx as FxRates).asOf, (fx as FxRates).source].filter(Boolean).join(', ')}).` : null;
  return {
    ...own,
    pnlPct: own.cost > 0 ? (own.pnl / own.cost) * 100 : Number.NaN,
    holdings: own_,
    valued: covered.map((holding) => ({ holding, value: into(holding.marketValue, currencyOf(holding)) })),
    uncostedValue: finiteSum(uncosted.map((holding) => into(holding.marketValue, currencyOf(holding)) ?? holding.marketValue)),
    gainNote: gainNotes(covered),
    rateNote: costedConverted.length > 0 ? GAIN_AT_TODAYS_RATE : null,
    noGain: noGainWords(covered),
    doubted: covered.some((holding) => holding.splitCheck === 'failed' && hasCost(holding)),
    whole: left.length === 0 && !unclear,
    note: [inNote, left.length > 0 ? `Not in this total: ${left.join('; ')}${unclear ? '.' : ''}` : null, unclear && `${unclear}.`].filter(Boolean).join(' ') || null,
  };
}

/** The book total as every account surface draws it: the account's currency and cash, and the day's rate when there is one. */
export function bookOf(data: { portfolio: PortfolioHolding[]; fx?: FxRates | null; baseCurrency?: string | null; cashAvailable?: number }, holdings: PortfolioHolding[] = data.portfolio): Book {
  return bookTotals(holdings, data.baseCurrency ?? null, data.cashAvailable ?? 0, data.fx ?? null);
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
      if (!leftOut.includes(holding.symbol)) leftOut.push(holding.symbol);
      continue;
    }
    const group = groups.get(currencyOf(holding)) ?? { now: 0, before: 0, symbols: [] };
    group.now += price * holding.quantity;
    group.before += previousClose * holding.quantity;
    if (!group.symbols.includes(holding.symbol)) group.symbols.push(holding.symbol);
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

/** A figure over several lots: NaN when any of them has none. */
const over = (lots: PortfolioHolding[], pick: (lot: PortfolioHolding) => number) => lots.reduce((sum, lot) => sum + pick(lot), 0);

/**
 * One row a share. A share bought more than once is several rows in an account, each with its own price
 * and date, but it is one holding to a size limit, a loss line, a list of names and a count of them.
 * The gain is over what was paid for all of it, so it is not known while any lot has no cost, and the
 * date is kept only when every lot has the same one.
 */
export function onePerName(holdings: PortfolioHolding[]): PortfolioHolding[] {
  return uniqueNames(holdings).map((symbol) => {
    const lots = holdings.filter((holding) => holding.symbol === symbol);
    const [first] = lots;
    if (lots.length === 1) return first!;
    const costed = lots.every(hasCost);
    const quantity = over(lots, (lot) => lot.quantity);
    const unrealisedPnl = costed ? over(lots, (lot) => lot.unrealisedPnl) : Number.NaN;
    const unclear = lots.find((lot) => lot.splitUnclear);
    return {
      ...first!,
      id: null,
      quantity,
      averagePrice: costed ? over(lots, (lot) => lot.averagePrice * lot.quantity) / quantity : 0,
      brokerageFee: over(lots, (lot) => lot.brokerageFee ?? 0),
      marketValue: over(lots, (lot) => lot.marketValue),
      unrealisedPnl,
      unrealisedPnlPercent: (unrealisedPnl / over(lots, costOf)) * 100,
      portfolioWeight: over(lots, (lot) => lot.portfolioWeight),
      currencyWeight: lots.some((lot) => lot.currencyWeight === undefined) ? undefined : over(lots, (lot) => lot.currencyWeight!),
      purchaseDate: lots.every((lot) => lot.purchaseDate === first!.purchaseDate) ? first!.purchaseDate : null,
      splitCheck: (['pending', 'failed'] as const).find((check) => lots.some((lot) => lot.splitCheck === check)),
      splitUnclear: unclear ? true : undefined,
      splitNote: (unclear ?? lots.find((lot) => lot.splitNote))?.splitNote,
    };
  });
}

/**
 * Weight of each priced holding within its own currency. The worker's weights win while every holding has
 * one: after an import the new holdings have none yet, and the old ones are shares of the book before it.
 */
export function withPortfolioWeights(holdings: PortfolioHolding[]): PortfolioHolding[] {
  const scanned = holdings.every((holding) => !isPriced(holding) || holding.portfolioWeight > 0);
  const totals = new Map(totalsByCurrency(holdings).map((total) => [total.currency, total.value]));
  const mixed = totals.size > 1;
  return holdings.map((holding) => {
    const total = totals.get(currencyOf(holding)) ?? 0;
    const computed = total > 0 ? (holding.marketValue / total) * 100 : Number.NaN;
    // With two currencies a weight "of the book" is not knowable without FX.
    if (mixed) return { ...holding, portfolioWeight: Number.NaN, currencyWeight: computed };
    return { ...holding, portfolioWeight: scanned && holding.portfolioWeight > 0 ? holding.portfolioWeight : computed, currencyWeight: undefined };
  });
}

/** " of AUD" after a weight within one currency; nothing when Lyra cannot tell which, so no "of unknown". */
const ofCurrency = (holding: { symbol?: string; currency?: string }) => (currencyOf(holding) === 'unknown' ? '' : ` of ${currencyOf(holding)}`);

/**
 * Each holding's share of everything held. One currency: as it came. Two: worked out at the day's exchange rate, or
 * null when there is no rate between them, so a size is never guessed.
 */
export function sharesOfAll(holdings: PortfolioHolding[], fx: FxRates | null): PortfolioHolding[] | null {
  const priced = holdings.filter(isPriced);
  if (new Set(priced.map(currencyOf)).size < 2) return holdings;
  const worth = new Map(priced.map((holding) => [holding, convert(holding.marketValue, currencyOf(holding), 'USD', fx)]));
  if ([...worth.values()].includes(null)) return null;
  const total = [...worth.values()].reduce<number>((sum, value) => sum + (value ?? 0), 0);
  return holdings.map((holding) => (worth.has(holding) ? { ...holding, portfolioWeight: ((worth.get(holding) ?? 0) / total) * 100 } : holding));
}

/** The day of the exchange rate behind those shares, or null where one currency needed none or there was no rate. */
export const shareRateDay = (holdings: PortfolioHolding[], fx: FxRates | null | undefined): string | null =>
  fx && sharesOfAll(holdings, null) === null && sharesOfAll(holdings, fx) !== null ? fx.asOf : null;

/** "the exchange rate of 24 Dec", or "the exchange rate read 10 Dec" when only the day it was read is known. */
export const rateInWords = (asOf: string): string => `the exchange rate ${asOf.startsWith('read ') ? asOf : `of ${asOf}`}`;

/** The weight as shown: "40.0%", or "62.0% of USD" when two currencies are held, or "-". */
export function weightText(holding: Pick<PortfolioHolding, 'portfolioWeight' | 'currencyWeight' | 'currency'> & { symbol?: string } & { splitCheck?: PortfolioHolding['splitCheck'] }): string {
  // A weight is a share of value, and value is not known until the split check is.
  if (holding.splitCheck) return holding.splitCheck === 'pending' ? 'Checking splits' : 'split unchecked';
  const own = holding.currencyWeight;
  return own !== undefined && Number.isFinite(own) ? `${formatPercent(own)}${ofCurrency(holding)}` : formatPercent(holding.portfolioWeight);
}

export interface ListedWeight {
  pct: number;
  /** The currency it is a share of, when two are held: "AUD", or 'unknown'. Null when it is of the whole book. */
  of: string | null;
}

/** One name's weight, its lots together, from the same figures `weightText` prints on each lot's row. Null when a row has none. */
export function listedWeight(lots: ReadonlyArray<Parameters<typeof weightText>[0]>): ListedWeight | null {
  const own = lots.some((lot) => lot.currencyWeight !== undefined && Number.isFinite(lot.currencyWeight));
  const pct = lots.reduce((sum, lot) => sum + (lot.splitCheck ? Number.NaN : (own ? lot.currencyWeight : lot.portfolioWeight) ?? Number.NaN), 0);
  return pct > 0 ? { pct, of: own ? currencyOf(lots[0]!) : null } : null;
}

/**
 * A phone row's share in the render's whole percent: "44% of book", or "62% of AUD" in a book held in
 * two currencies, where each currency's holdings are shares of their own total.
 */
export function rowWeightText(holding: Parameters<typeof weightText>[0]): string {
  if (holding.splitCheck) return weightText(holding);
  const own = holding.currencyWeight;
  if (own !== undefined && Number.isFinite(own)) return `${formatPercent(own, 0)}${ofCurrency(holding)}`;
  return Number.isFinite(holding.portfolioWeight) ? `${formatPercent(holding.portfolioWeight, 0)} of book` : weightText(holding);
}
