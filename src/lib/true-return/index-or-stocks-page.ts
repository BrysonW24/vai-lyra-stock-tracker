/**
 * What the "Index fund or stocks" page shows (index-fund-or-stocks-b-v3.html). Pure: the page reads, this works it
 * out, the kit draws.
 *
 * Every figure is `trueReturnIn`'s. The company rows are the same sum one name at a time, and the daily line ends on
 * the two figures over it, so nothing here can disagree with the headline. It never says which side to buy.
 */
import type { DailyRates } from '@/lib/market/aud-per-usd';
import { holdingKind } from '@/lib/market/holding-kind';
import { FUND, INDEX_NAME, type IndexSeries } from '@/lib/portfolio-frame';
import type { ClosesBySymbol } from '@/lib/portfolio-lines';
import { currencyOf, isPriced, noWorth } from '@/lib/portfolio-totals';
import type { ActionsBySymbol } from '@/lib/request-holding-actions';
import { currencyFor, reasons } from '@/lib/true-return/held-and-sold';
import { indexOrStocks } from '@/lib/true-return/index-or-stocks';
import type { SoldShares } from '@/lib/true-return/sold-shares';
import { closeOn, parcelsOf, trueReturnIn, type Parcel, type ReturnCurrency, type ReturnLeftOut, type ReturnMarket, type TrueReturn } from '@/lib/true-return/true-return';
import type { PortfolioHolding } from '@/types/scanner';

const DAY_MS = 86_400_000;

/** What every sum on the page shares. */
interface Terms {
  currency: ReturnCurrency;
  market: ReturnMarket;
  actions: ActionsBySymbol | null;
  /** Australian dollars for one US dollar, day by day. */
  audPerUsd: IndexSeries | null;
}

export interface CompanyRow {
  symbol: string;
  /** Put in, in the page's currency. The rows are in this order, largest first: never best first. */
  cost: number;
  gain: number;
  /** What the same money made in the fund over the same days. */
  indexGain: number;
  /** None of it is held any more. */
  sold: boolean;
}

export interface MoneyLine {
  days: string[];
  /** Money made by each day, both ending on the row's own figures. */
  yours: number[];
  fund: number[];
  /** The shares still held: what they were worth, and what had been put in. */
  worth: number[];
  putIn: number[];
  marks: Array<{ at: number; kind: 'buy' | 'sell' }>;
}

export interface NotCounted {
  symbol: string;
  why: string;
  /** Still held with no purchase date, so the reader can add one. */
  needsDate: boolean;
}

export interface HeldSplit {
  /** Percents of what is held. They add to 100. */
  indexFunds: number;
  companies: number;
  notCounted: number;
  /** The index funds the reader holds, and their worth in the page's currency. */
  names: string[];
  worth: number;
}

interface Seen {
  currency: ReturnCurrency;
  notCounted: NotCounted[];
  /** What the figures are set against, by its short name, and the last day of its prices. */
  funds: Array<{ name: string; day: string }>;
  /** Two currencies are in the figures, so the exchange rate is too. Its last day. */
  rateDay: string | null;
}

export type IndexOrStocksPage =
  | { kind: 'nothing' }
  | { kind: 'failed'; why: 'prices' | 'sales' | 'rates' }
  /** Bought on or after the last day of prices, so neither side has moved yet. */
  | (Seen & { kind: 'wait'; names: string[]; day: string | null })
  /** Nothing to compare. `companies`: some are held or were sold, and none could be counted. */
  | (Seen & { kind: 'none'; companies: boolean })
  /** `unsure`: a code is held or was sold that could be a company. */
  | (Seen & { kind: 'funds'; unsure: boolean; names: string[]; worth: number; gain: number | null; cost: number; line: MoneyLine | null })
  | (Seen & {
      kind: 'compared';
      row: TrueReturn;
      /** A company is among those not counted. */
      part: boolean;
      companies: CompanyRow[];
      heldDays: number;
      /** Null when one of the names has no daily prices for all the days it was held: two bars are drawn instead. */
      line: MoneyLine | null;
      /** Null with no index fund held. */
      split: HeldSplit | null;
    });

/** The rates into the page's currency, as `trueReturnIn` uses them. */
const ratesInto = ({ currency, audPerUsd }: Terms): IndexSeries | null =>
  audPerUsd && currency === 'USD' ? { dates: audPerUsd.dates, closes: audPerUsd.closes.map((rate) => 1 / rate) } : audPerUsd;

/**
 * The sum on some of the row's purchases, with dividends as the whole row has them. Null when it can only be done the
 * other way: the index can start before the fund, and a purchase from between the two is not in a row set on the fund.
 */
function partOf(parcels: Parcel[], row: TrueReturn, { currency, market, actions, audPerUsd }: Terms): TrueReturn | null {
  const part = trueReturnIn({ parcels, leftOut: [] }, currency, market, row.withDividends ? actions : null, audPerUsd);
  return part?.withDividends === row.withDividends ? part : null;
}

/** Whole numbers for the screen that add to the whole number of their sum, each within one of its own figure. */
export function wholesThatAdd(values: number[]): number[] {
  const whole = values.map(Math.floor);
  const short = Math.round(values.reduce((sum, value) => sum + value, 0)) - whole.reduce((sum, value) => sum + value, 0);
  const next = values.map((value, at) => ({ at, over: value - Math.floor(value) })).sort((a, b) => b.over - a.over || a.at - b.at);
  for (const { at } of next.slice(0, Math.max(0, short))) whole[at]! += 1;
  return whole;
}

/** One row a company. They add to the row's two gains. */
export function companyRows(parcels: Parcel[], leftOut: ReturnLeftOut[], row: TrueReturn, terms: Terms): CompanyRow[] {
  return [...new Set(parcels.map(({ symbol }) => symbol))]
    .flatMap((symbol): CompanyRow[] => {
      const mine = parcels.filter((parcel) => parcel.symbol === symbol);
      const total = partOf(mine, row, terms)?.total;
      if (!total) return [];
      const held = mine.some(({ soldOn }) => soldOn === null) || leftOut.some((out) => out.symbol === symbol && out.soldOn === null && out.reason !== 'day');
      return [{ symbol, cost: total.cost, gain: total.gain, indexGain: total.indexGain, sold: !held }];
    })
    .sort((a, b) => b.cost - a.cost || a.symbol.localeCompare(b.symbol));
}

/** Days the money was in, on average: a bigger purchase counts for more, and one that was sold stops at its sale. */
export function averageDaysHeld(parcels: Parcel[], row: TrueReturn, terms: Terms): number {
  let cost = 0;
  let days = 0;
  for (const parcel of parcels) {
    const paid = partOf([parcel], row, terms)?.total.cost;
    if (!paid) continue;
    cost += paid;
    days += paid * Math.max(0, (Date.parse(parcel.soldOn ?? row.indexDate) - Date.parse(parcel.boughtOn)) / DAY_MS);
  }
  return cost > 0 ? days / cost : 0;
}

/** "Held 15 months on average": whole months by the calendar, rounded down, or days when under one. */
export function heldWords(days: number, end: string): string {
  const whole = Math.floor(days + 1e-6);
  const from = new Date(Date.parse(`${end}T00:00:00Z`) - whole * DAY_MS);
  const to = new Date(`${end}T00:00:00Z`);
  const months = (to.getUTCFullYear() - from.getUTCFullYear()) * 12 + to.getUTCMonth() - from.getUTCMonth() - (to.getUTCDate() < from.getUTCDate() ? 1 : 0);
  if (months >= 1) return `Held ${months} month${months === 1 ? '' : 's'} on average`;
  return whole >= 1 ? `Held ${whole} day${whole === 1 ? '' : 's'} on average` : 'Held under a day on average';
}

/** A series' last figure on or before each of these days. Null before it starts. */
function along(series: IndexSeries, days: string[]): Array<number | null> {
  let at = -1;
  return days.map((day) => {
    while (at + 1 < series.dates.length && series.dates[at + 1]! <= day) at++;
    return at < 0 ? null : series.closes[at]!;
  });
}

/** The place of the last day on or before this one, or the first day. */
const placeOf = (days: string[], when: string) => {
  let place = 0;
  while (place + 1 < days.length && days[place + 1]! <= when) place++;
  return place;
};

/**
 * The row drawn day by day: money made on both sides from the first purchase, with dividends on both or on neither as
 * the row has them. A sale freezes its own part on both sides. The last day is the row's own two figures.
 *
 * Null when a name has no close for the day it was bought: a line for some of the money would not be the figure over it.
 */
export function moneyLine(parcels: Parcel[], row: TrueReturn, closes: ClosesBySymbol | null, terms: Terms): MoneyLine | null {
  const figures = row.withDividends ? terms.market.funds : terms.market.indices;
  const counted = parcels.filter((parcel) => partOf([parcel], row, terms));
  if (!closes || !figures || !counted.length) return null;
  const rates = ratesInto(terms);
  const used = [...new Set(counted.map((parcel) => parcel.currency as ReturnCurrency))];
  // Two markets open on different days. Each keeps its last figure through a day only the other traded.
  const every = [...new Set(used.flatMap((own) => figures[own]!.dates))].sort();
  const days = every.slice(placeOf(every, row.since));
  if (days.length < 2) return null;
  const end = days.length - 1;
  const levels = new Map(used.map((own) => [own, along(figures[own]!, days)]));
  const rateOn = rates ? along(rates, days) : null;
  const sums = () => days.map(() => 0);
  const line: MoneyLine = { days, yours: sums(), fund: sums(), worth: sums(), putIn: sums(), marks: [] };
  const mark = (at: number, kind: 'buy' | 'sell') => {
    if (!line.marks.some((other) => other.at === at && other.kind === kind)) line.marks.push({ at, kind });
  };

  for (const parcel of counted) {
    const own = parcel.currency as ReturnCurrency;
    const series = closes[parcel.symbol];
    if (!series?.closes.length) return null;
    const price = along(series, days);
    const from = placeOf(days, parcel.boughtOn);
    if (price[from] === null) return null;
    const into = (day: string) => (own === terms.currency ? 1 : closeOn(rates!, day)!);
    const rateAt = (at: number) => (own === terms.currency ? 1 : rateOn![at]!);
    const paid = parcel.cost * into(parcel.boughtOn);
    const start = closeOn(figures[own]!, parcel.boughtOn)!;
    const to = parcel.soldOn ? placeOf(days, parcel.soldOn) : null;
    const payments = row.withDividends ? (terms.actions?.[parcel.symbol]?.dividends ?? []).filter(({ exDate }) => exDate > parcel.boughtOn && (!parcel.soldOn || exDate <= parcel.soldOn)) : [];
    const paidOut = days.map(() => 0);
    for (const { exDate, amount } of payments) if (exDate <= days[end]!) paidOut[placeOf(days, exDate)]! += amount * parcel.sharesToday * into(exDate);

    let dividends = 0;
    let gone: { yours: number; fund: number } | null = null;
    for (let at = from; at <= end; at++) {
      dividends += paidOut[at]!;
      if (to !== null && at >= to) {
        gone ??= {
          yours: parcel.worth * into(parcel.soldOn!) - paid,
          fund: parcel.cost * (closeOn(figures[own]!, parcel.soldOn!)! / start) * into(parcel.soldOn!) - paid,
        };
        line.yours[at]! += gone.yours + dividends;
        line.fund[at]! += gone.fund;
        continue;
      }
      const worth = price[at]! * parcel.sharesToday * (rateAt(at) ?? into(parcel.boughtOn));
      line.yours[at]! += worth - paid + dividends;
      line.fund[at]! += parcel.cost * (levels.get(own)![at]! / start) * (rateAt(at) ?? into(parcel.boughtOn)) - paid;
      if (parcel.soldOn === null) {
        line.worth[at]! += worth;
        line.putIn[at]! += paid;
      }
    }
    mark(from, 'buy');
    if (to !== null) mark(to, 'sell');
  }
  // A price newer than the last close still ends the line on the headline.
  line.yours[end] = row.total.gain;
  line.fund[end] = row.total.indexGain;
  line.worth[end] = row.held.cost + row.held.price + row.held.currency;
  line.marks.sort((a, b) => a.at - b.at);
  return line;
}

/** A holding's worth in the page's currency at the latest rate. Null in any other currency, or with no rate. */
function worthIn(holding: PortfolioHolding, terms: Terms): number | null {
  const own = currencyOf(holding);
  if (own === terms.currency) return holding.marketValue;
  const rate = ratesInto(terms)?.closes.at(-1);
  return rate && (own === 'USD' || own === 'AUD') ? holding.marketValue * rate : null;
}

/** What is held now, by worth. Null when a holding in US or Australian dollars cannot be put in the page's currency. */
function splitOf(holdings: PortfolioHolding[], terms: Terms, partFor: (holding: PortfolioHolding) => 'indexFunds' | 'companies' | 'notCounted'): HeldSplit | null {
  const sums = { indexFunds: 0, companies: 0, notCounted: 0 };
  const names = new Set<string>();
  for (const holding of holdings.filter(isPriced)) {
    const own = currencyOf(holding);
    const worth = worthIn(holding, terms);
    if (worth === null) {
      if (own === 'USD' || own === 'AUD') return null;
      continue;
    }
    const part = partFor(holding);
    sums[part] += worth;
    if (part === 'indexFunds') names.add(holding.symbol);
  }
  const all = sums.indexFunds + sums.companies + sums.notCounted;
  if (!(sums.indexFunds > 0)) return null;
  const percent = (worth: number) => (worth / all) * 100;
  return { indexFunds: percent(sums.indexFunds), companies: percent(sums.companies), notCounted: percent(sums.notCounted), names: [...names].sort(), worth: sums.indexFunds };
}

const capital = (words: string) => words.charAt(0).toUpperCase() + words.slice(1);

export function indexOrStocksPage({ holdings, sold, market, actions, closes, base }: {
  holdings: PortfolioHolding[];
  /** Null when the sales could not all be read: a return without them would not be the reader's. */
  sold: SoldShares | null;
  market: (ReturnMarket & { rates?: DailyRates | null }) | null;
  /** For the names held and sold. */
  actions: ActionsBySymbol | null;
  /** Daily closes for the same names. Null when not read: there is then no line. */
  closes: ClosesBySymbol | null;
  /** The currency the reader's one total is in. */
  base: string | null;
}): IndexOrStocksPage {
  if (!sold) return { kind: 'failed', why: 'sales' };
  const book = parcelsOf(holdings, sold);
  const all = [...new Set([...book.parcels, ...book.leftOut].map(({ symbol }) => symbol))];
  if (!all.length) return { kind: 'nothing' };
  // With no answer about the names, only the funds on Lyra's own list are known.
  if (!market || (!actions && all.some((symbol) => holdingKind(symbol, null) === 'unknown'))) return { kind: 'failed', why: 'prices' };

  const chosen = currencyFor(book, base);
  const rates = market.rates?.dates.length ? market.rates : null;
  if (chosen?.both && !rates) return { kind: 'failed', why: 'rates' };
  const terms: Terms = { currency: chosen?.currency ?? (base === 'USD' ? 'USD' : 'AUD'), market, actions, audPerUsd: rates && { dates: rates.dates, closes: rates.audPerUsd } };
  const { stocks, indexFunds, otherFunds, unknown } = indexOrStocks({ book, ...terms });
  const of = (names: string[]) => book.parcels.filter(({ symbol }) => names.includes(symbol));
  const mine = of(stocks.names);
  const inDollars = (parcel: Parcel) => parcel.currency === 'USD' || parcel.currency === 'AUD';
  /** Neither the index nor the fund says anything about it. A fund that was read and starts later does. */
  const unread = ({ currency, boughtOn }: Parcel) => {
    const own = currency as ReturnCurrency;
    const fund = market.funds?.[own];
    return !market.indices[own]?.closes.length && !(fund?.closes.length && closeOn(fund, boughtOn) === null);
  };
  if (!stocks.row && mine.some((parcel) => inDollars(parcel) && unread(parcel))) return { kind: 'failed', why: 'prices' };

  // Every purchase is in a row or is named here. With no row at all, none of them reached the fund's prices.
  const missing = stocks.row?.leftOut ?? [...book.leftOut.filter(({ symbol }) => stocks.names.includes(symbol)), ...mine.map((parcel): ReturnLeftOut => ({ ...parcel, reason: inDollars(parcel) ? 'early' : 'currency' }))];
  const words = { ...reasons(stocks.row?.withDividends ?? false), date: 'no purchase date saved' };
  const troubled = holdings.filter((holding) => indexFunds.names.includes(holding.symbol) && (!isPriced(holding) || holding.splitCheck));
  const notCounted: NotCounted[] = [
    ...otherFunds.map((symbol) => ({ symbol, why: 'Another fund', needsDate: false })),
    ...unknown.map((symbol) => ({ symbol, why: actions?.[symbol] === null ? 'Could not be read just now' : 'A code Lyra does not know', needsDate: false })),
    ...[...new Set(missing.map(({ symbol }) => symbol))].map((symbol) => {
      const its = missing.filter((row) => row.symbol === symbol);
      const said = [...new Set(its.map(({ reason }) => words[reason]))].join(', ');
      return { symbol, why: stocks.row?.counted.includes(symbol) ? `Part of it: ${said}` : capital(said), needsDate: its.some(({ reason, soldOn }) => reason === 'date' && soldOn === null) };
    }),
    ...[...new Map(troubled.map((holding) => [holding.symbol, holding])).values()].map((holding) => ({
      symbol: holding.symbol,
      why: capital(words[!isPriced(holding) ? noWorth(holding) : holding.splitCheck === 'pending' ? 'checking' : 'split']),
      needsDate: false,
    })),
  ];

  const seenBy = (row: TrueReturn | null, parcels: Parcel[]): Seen => {
    const used = row ? [...new Set(parcels.filter(({ symbol }) => row.counted.includes(symbol)).map(({ currency }) => currency as ReturnCurrency))] : [];
    const figures = row?.withDividends ? market.funds! : market.indices;
    return {
      currency: terms.currency,
      notCounted,
      funds: used.sort().reverse().flatMap((own) => {
        const day = figures[own]?.dates.at(-1);
        return day ? [{ name: row?.withDividends ? FUND[own].symbol.replace('.AX', '') : INDEX_NAME[own], day }] : [];
      }),
      rateDay: used.some((own) => own !== terms.currency) ? (rates?.dates.at(-1) ?? null) : null,
    };
  };

  if (!stocks.names.length) {
    const funds = holdings.filter((holding) => indexFunds.names.includes(holding.symbol) && !troubled.includes(holding));
    const worths = funds.map((holding) => worthIn(holding, terms));
    if (!funds.length || worths.some((worth) => worth === null)) return { ...seenBy(null, []), kind: 'none', companies: false };
    const { row } = indexFunds;
    const bought = of(indexFunds.names).filter(({ soldOn }) => soldOn === null);
    // A gain on some of the money would not belong beside the worth of all of it.
    const whole = row && row.held.cost > 0 && !troubled.length && !row.leftOut.some(({ soldOn, reason }) => soldOn === null && reason !== 'day') ? row : null;
    return {
      ...seenBy(row, bought),
      kind: 'funds',
      unsure: unknown.length > 0,
      names: [...new Set(funds.map(({ symbol }) => symbol))].sort(),
      worth: worths.reduce<number>((sum, worth) => sum + worth!, 0),
      gain: whole ? whole.held.price + whole.held.currency : null,
      cost: whole?.held.cost ?? 0,
      line: whole ? moneyLine(bought, partOf(bought, whole, terms) ?? whole, closes, terms) : null,
    };
  }

  const { row } = stocks;
  if (!row) return { ...seenBy(null, []), kind: 'none', companies: true };
  const seen = seenBy(row, mine);
  if (row.since >= row.indexDate) {
    const days = [...new Set(mine.filter(({ symbol }) => row.counted.includes(symbol)).map(({ boughtOn }) => boughtOn))];
    return { ...seen, kind: 'wait', names: row.counted, day: days.length === 1 ? days[0]! : null };
  }
  const heldAndCounted = new Set(mine.filter((parcel) => parcel.soldOn === null && partOf([parcel], row, terms)).map(({ symbol }) => symbol));
  return {
    ...seen,
    kind: 'compared',
    row,
    part: missing.length > 0,
    companies: companyRows(mine, missing, row, terms),
    heldDays: averageDaysHeld(mine, row, terms),
    line: moneyLine(mine, row, closes, terms),
    split: splitOf(holdings, terms, (holding) => (heldAndCounted.has(holding.symbol) ? 'companies' : indexFunds.names.includes(holding.symbol) && !troubled.includes(holding) ? 'indexFunds' : 'notCounted')),
  };
}

/** The place a chart of the last so many months starts. Null when the line does not reach back that far: the switch then leaves it out. */
export function placeBack(days: string[], months: number): number | null {
  const end = days.at(-1);
  if (!end) return null;
  const [year, month, date] = end.split('-').map(Number) as [number, number, number];
  const last = new Date(Date.UTC(year, month - months, 0)).getUTCDate();
  const from = new Date(Date.UTC(year, month - 1 - months, Math.min(date, last))).toISOString().slice(0, 10);
  return days[0]! < from ? placeOf(days, from) : null;
}
