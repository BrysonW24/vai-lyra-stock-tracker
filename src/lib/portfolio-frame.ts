/**
 * The whole-portfolio frame: how concentrated the book is by name and by theme, how much of it is
 * priced in each currency (in Australian dollars), and how the same money would have gone in a
 * market index. Figures only - it says what is, never what to do.
 */
import { currencyOf, hasCost, isPriced, noWorth, SHARES_UNCLEAR, uniqueNames } from '@/lib/portfolio-totals';
import { dayWords } from '@/lib/track-record';
import { WORLD_INSTRUMENTS, WORLD_THEMES } from '@/lib/world/instruments';
import type { ActionsBySymbol } from '@/lib/request-holding-actions';
import type { PortfolioHolding } from '@/types/scanner';

/** The wide themes only: the AI chain steps are parts of "AI" and would repeat it. */
const WIDE_THEMES = ['ai', 'chips', 'robotics', 'quantum', 'cybersecurity'];
/** The wide themes a share is in, as ids of WORLD_THEMES. Empty when none is listed. */
export const themesOf = (symbol: string): string[] => WORLD_INSTRUMENTS.find((i) => i.symbol === symbol)?.themes?.filter((id) => WIDE_THEMES.includes(id)) ?? [];

export interface Share {
  name: string;
  percent: number;
}

export interface Spread {
  totalAud: number;
  byName: Share[];
  /** A company can sit in more than one theme, so these can add to more than 100. */
  byTheme: Share[];
  byCurrency: Share[];
  /** Holdings these figures leave out: no price, or a currency with no rate here. */
  leftOut: string[];
}

export function spread(holdings: PortfolioHolding[], audPerUsd: number | null): Spread {
  const leftOut: PortfolioHolding[] = [];
  const valued: Array<{ symbol: string; currency: string; aud: number }> = [];
  for (const holding of holdings) {
    const currency = currencyOf(holding);
    const rate = currency === 'AUD' ? 1 : currency === 'USD' ? audPerUsd : null;
    if (!isPriced(holding) || rate === null) leftOut.push(holding);
    else valued.push({ symbol: holding.symbol, currency, aud: holding.marketValue * rate });
  }
  const totalAud = valued.reduce((sum, row) => sum + row.aud, 0);
  const shares = (rows: Array<[string, number]>): Share[] => {
    const sums = new Map<string, number>();
    for (const [name, aud] of rows) sums.set(name, (sums.get(name) ?? 0) + aud);
    return totalAud > 0 ? [...sums].map(([name, aud]) => ({ name, percent: (aud / totalAud) * 100 })).sort((a, b) => b.percent - a.percent) : [];
  };
  return {
    totalAud,
    byName: shares(valued.map((row) => [row.symbol, row.aud])),
    byTheme: shares(
      valued.flatMap((row): Array<[string, number]> => {
        const themes = themesOf(row.symbol);
        return themes.length ? themes.map((id) => [WORLD_THEMES[id]!, row.aud]) : [['No theme listed', row.aud]];
      }),
    ),
    byCurrency: shares(valued.map((row) => [row.currency, row.aud])),
    leftOut: uniqueNames(leftOut),
  };
}

/** Daily closes of an index, oldest first. */
export interface IndexSeries {
  dates: string[];
  closes: number[];
}

/** Why a purchase is not in the comparison: the first of these that holds, in this order. */
export type LeftOutReason = 'unclear' | 'price' | 'checking' | 'split' | 'cost' | 'date' | 'early';

export interface LeftOut {
  symbol: string;
  reason: LeftOutReason;
  /** Another purchase of the same share is counted, so only part of the holding is missing. */
  partly: boolean;
}

export interface Comparison {
  currency: 'USD' | 'AUD';
  /** What the money is set against: a fund when dividends count on both sides, else the bare index. */
  index: string;
  yoursPct: number;
  indexPct: number;
  /** Yours less the index's, in points. */
  gapPts: number;
  /** Dividends count on both sides, or on neither: never on one. */
  withDividends: boolean;
  /** Dividends your counted shares went ex on since you bought them, in this currency. Zero when they are left out. */
  dividends: number;
  /** The earliest purchase day among the holdings counted. */
  since: string;
  /** The trading day of the latest index figure used. While that market is open it is not yet a close. */
  indexDate: string;
  counted: number;
  /** Names with a purchase left out: in this currency but without a price, a purchase date, or a date the series reaches. */
  skipped: number;
  /** Each of those names once, with why. Empty when the figure covers every holding in this currency. */
  leftOut: LeftOut[];
  /**
   * How much of this currency's value the figure covers, in percent. Null when a holding left out has no price, so
   * the share cannot be worked out.
   */
  coveredPct: number | null;
  /** The first day of the figures the money is set against: the fund's when dividends count, else the index's. A purchase before it is left out. */
  seriesFrom: string;
}

/** A currency with holdings and no comparison at all. */
export interface NotCompared {
  currency: 'USD' | 'AUD';
  index: string;
  /** The index figures could not be read, so no holding in this currency was looked at. */
  unread: boolean;
  leftOut: LeftOut[];
  seriesFrom: string | null;
}

export const INDEX_NAME = { USD: 'S&P 500', AUD: 'ASX 200' } as const;
/** Funds anyone could have bought instead. Their closes come with dividends put back in (/api/portfolio/frame). */
export const FUND = { USD: { symbol: 'SPY', name: 'S&P 500 fund (SPY)' }, AUD: { symbol: 'STW.AX', name: 'ASX 200 fund (STW)' } } as const;

type ByCurrency = Partial<Record<'USD' | 'AUD', IndexSeries | null>>;

/** The close on that day, or the last one before it. Null when the series starts later. */
function closeAt(series: IndexSeries, date: string): number | null {
  let found: number | null = null;
  for (let i = 0; i < series.dates.length && series.dates[i]! <= date; i++) found = series.closes[i]!;
  return found;
}

function whyLeftOut(holding: PortfolioHolding, series: IndexSeries): LeftOutReason | null {
  if (!isPriced(holding)) return noWorth(holding);
  // A check still running is not one that failed: the first clears by itself, the second does not.
  if (holding.splitCheck) return holding.splitCheck === 'pending' ? 'checking' : 'split';
  if (!hasCost(holding)) return 'cost';
  if (!holding.purchaseDate) return 'date';
  return closeAt(series, holding.purchaseDate) ? null : 'early';
}

interface Skipped {
  holding: PortfolioHolding;
  why: LeftOutReason;
}

/** Each name once, with the reason of its first purchase left out. */
function namedLeftOut(skipped: Skipped[], counted: PortfolioHolding[]): LeftOut[] {
  const kept = new Set(counted.map((holding) => holding.symbol));
  const out: LeftOut[] = [];
  for (const { holding, why } of skipped) {
    if (out.some((row) => row.symbol === holding.symbol)) continue;
    out.push({ symbol: holding.symbol, reason: why, partly: kept.has(holding.symbol) });
  }
  return out;
}

/**
 * What a holding's shares were due in dividends after the day it was bought, up to `until`. A share bought on the
 * ex-date itself does not get that dividend. Null when it is not known: no read, or paid in another currency.
 */
function dividendsSince(holding: PortfolioHolding, currency: string, until: string, actions: ActionsBySymbol): number | null {
  const known = actions[holding.symbol];
  if (!known) return null;
  if (known.dividends.length > 0 && known.currency !== currency) return null;
  return known.dividends.reduce((sum, d) => (d.exDate > holding.purchaseDate! && d.exDate <= until ? sum + d.amount * holding.quantity : sum), 0);
}

/**
 * Each holding's cost put into the index of its own currency on its purchase date, against what the
 * holding is worth now. Same currency on both sides, so no exchange rate enters the comparison.
 *
 * With `funds` and `actions`, dividends count on both sides: yours as cash on top of the value, the fund's as its
 * restated closes. If one counted holding's dividends are not known, that currency falls back to price only on both
 * sides, because adding them to one alone would flatter it.
 */
export function compareWithIndex(holdings: PortfolioHolding[], indices: ByCurrency, funds: ByCurrency = {}, actions: ActionsBySymbol | null = null): Comparison[] {
  const out: Comparison[] = [];
  for (const currency of ['USD', 'AUD'] as const) {
    const rows = holdings.filter((holding) => currencyOf(holding) === currency);
    if (rows.length === 0) continue;
    const fund = funds[currency];
    const row = (fund && actions && against(rows, currency, fund, actions)) || against(rows, currency, indices[currency], null);
    if (row) out.push(row);
  }
  return out;
}

function against(rows: PortfolioHolding[], currency: 'USD' | 'AUD', series: IndexSeries | null | undefined, actions: ActionsBySymbol | null): Comparison | null {
  if (!series?.closes.length) return null;
  const latest = series.closes[series.closes.length - 1]!;
  const indexDate = series.dates[series.dates.length - 1]!;
  let cost = 0;
  let value = 0;
  let indexValue = 0;
  let dividends = 0;
  const counted: PortfolioHolding[] = [];
  const skipped: Skipped[] = [];
  let since = '';
  for (const holding of rows) {
    const paid = holding.averagePrice * holding.quantity + (holding.brokerageFee ?? 0);
    const why = whyLeftOut(holding, series);
    if (why) {
      skipped.push({ holding, why });
      continue;
    }
    const then = closeAt(series, holding.purchaseDate!)!;
    if (actions) {
      const due = dividendsSince(holding, currency, indexDate, actions);
      if (due === null) return null;
      dividends += due;
    }
    cost += paid;
    value += holding.marketValue;
    indexValue += paid * (latest / then);
    if (!since || holding.purchaseDate! < since) since = holding.purchaseDate!;
    counted.push(holding);
  }
  if (!counted.length) return null;
  const held = rows.reduce((sum, holding) => sum + holding.marketValue, 0);
  const yoursPct = ((value + dividends) / cost - 1) * 100;
  const indexPct = (indexValue / cost - 1) * 100;
  return {
    currency,
    index: actions ? FUND[currency].name : INDEX_NAME[currency],
    yoursPct,
    indexPct,
    gapPts: yoursPct - indexPct,
    withDividends: actions !== null,
    dividends,
    since,
    indexDate,
    // A share bought on several days is several rows and one holding.
    counted: uniqueNames(counted).length,
    skipped: uniqueNames(skipped.map(({ holding }) => holding)).length,
    leftOut: namedLeftOut(skipped, counted),
    coveredPct: skipped.some(({ why }) => why === 'price' || why === 'unclear') || !(held > 0) ? null : (value / held) * 100,
    seriesFrom: series.dates[0]!,
  };
}

export interface SameMoneyLines {
  /** YYYY-MM-DD, oldest first: the index's days from the first counted purchase to its latest figure. */
  days: string[];
  /** Your gain by each day, as a percent of all the money counted. Null on a day a counted share has no close read. */
  yours: Array<number | null>;
  /** What the same money had gained in the index or fund by each day, as a percent of all the money counted. */
  index: number[];
}

/** A series read along other days: the close on each day, or the last one before it. Null until its first close. */
function closesAlong(series: IndexSeries, days: string[]): Array<number | null> {
  const out: Array<number | null> = [];
  let next = 0;
  let last: number | null = null;
  for (const day of days) {
    while (next < series.dates.length && series.dates[next]! <= day) last = series.closes[next++]!;
    out.push(last);
  }
  return out;
}

/**
 * The comparison of `compareWithIndex` drawn over time: on each day, what you had gained on the money put in by
 * then, and what the same money had gained in the index or fund. The same purchases are counted as in `row`, against
 * the same series, with dividends on both sides or on neither as `row` has them.
 *
 * Each day's gain is given as a percent of ALL the money counted, the figure `row` divides by, so the two lines end
 * on the row's own two figures. Money put in has gained nothing yet, so a purchase moves neither line on its day:
 * putting money in never reads as a gain, and never as a loss. (Dividing by the money in so far would drop both
 * lines off a cliff on every purchase.) So a point before the last purchase is not that day's return: it is how
 * much of today's figure had been made by then. A week, a month and a year ask another question and are worked
 * out another way (`timeWeightedLine`).
 *
 * `closes` is each holding's daily closes (/api/holdings/closes). Null when a counted holding has none, or the
 * row's series was not passed: a line for some of the money would not be the figure beside it.
 */
export function sameMoneyLines(
  holdings: PortfolioHolding[],
  row: Comparison,
  closes: Record<string, IndexSeries | null | undefined>,
  indices: ByCurrency,
  funds: ByCurrency = {},
  actions: ActionsBySymbol | null = null,
): SameMoneyLines | null {
  const series = row.withDividends ? funds[row.currency] : indices[row.currency];
  const paidOut = row.withDividends ? actions : null;
  if (!series?.closes.length || (row.withDividends && !paidOut)) return null;
  const counted = holdings.filter((holding) => currencyOf(holding) === row.currency && whyLeftOut(holding, series) === null);
  if (counted.length === 0 || counted.some((holding) => !closes[holding.symbol]?.closes.length)) return null;
  if (paidOut && counted.some((holding) => dividendsSince(holding, row.currency, row.indexDate, paidOut) === null)) return null;

  // The index's last figure on or before the first purchase is where that money went in, so the lines start there.
  const since = counted.map((holding) => holding.purchaseDate!).reduce((first, day) => (day < first ? day : first));
  let start = 0;
  while (start + 1 < series.dates.length && series.dates[start + 1]! <= since) start++;
  const days = series.dates.slice(start);
  const lots = counted.map((holding) => {
    let from = 0;
    while (from + 1 < series.dates.length && series.dates[from + 1]! <= holding.purchaseDate!) from++;
    return {
      holding,
      paid: holding.averagePrice * holding.quantity + (holding.brokerageFee ?? 0),
      // The day this money went into the index, and the index's level then: the same pair `compareWithIndex` uses.
      from: series.dates[from]!,
      then: series.closes[from]!,
      close: closesAlong(closes[holding.symbol]!, days),
    };
  });

  // One figure divides every day: all the money counted, as in `row`. A purchase then moves neither line.
  const all = lots.reduce((sum, lot) => sum + lot.paid, 0);
  const yours: Array<number | null> = [];
  const index: number[] = [];
  days.forEach((day, at) => {
    let cost = 0;
    let value = 0;
    let same = 0;
    let unread = false;
    for (const lot of lots) {
      if (lot.from > day) continue;
      cost += lot.paid;
      same += lot.paid * (series.closes[start + at]! / lot.then);
      const close = lot.close[at];
      if (close === null || close === undefined) unread = true;
      else value += close * lot.holding.quantity + (paidOut ? dividendsSince(lot.holding, row.currency, day, paidOut)! : 0);
    }
    index.push(((same - cost) / all) * 100);
    yours.push(unread ? null : ((value - cost) / all) * 100);
  });
  // The last day is the page's own figure: a price newer than the last close still ends the line on the headline.
  yours[yours.length - 1] = row.yoursPct;
  index[index.length - 1] = row.indexPct;
  return { days, yours, index };
}

/**
 * The currencies with holdings and no comparison, and why. A figure that is missing is said, never just absent:
 * a book with no purchase dates would otherwise show nothing here and give no reason.
 */
export function notCompared(holdings: PortfolioHolding[], compared: Comparison[], indices: ByCurrency): NotCompared[] {
  const out: NotCompared[] = [];
  for (const currency of ['USD', 'AUD'] as const) {
    const rows = holdings.filter((holding) => currencyOf(holding) === currency);
    if (rows.length === 0 || compared.some((row) => row.currency === currency)) continue;
    const series = indices[currency]?.closes.length ? indices[currency]! : null;
    const skipped = series ? rows.flatMap((holding) => {
      const why = whyLeftOut(holding, series);
      return why ? [{ holding, why }] : [];
    }) : [];
    out.push({ currency, index: INDEX_NAME[currency], unread: !series, leftOut: namedLeftOut(skipped, []), seriesFrom: series?.dates[0] ?? null });
  }
  return out;
}

/** Under half a point either way reads as level: day-to-day price moves are bigger than that. */
const LEVEL_PTS = 0.5;

/** The comparison in one line: "2.1 points behind an S&P 500 fund (SPY)". */
export function gapWords(row: Comparison): string {
  if (Math.abs(row.gapPts) < LEVEL_PTS) return `About level with the ${row.index}`;
  return `${Math.abs(row.gapPts).toFixed(1)} points ${row.gapPts > 0 ? 'ahead of' : 'behind'} the ${row.index}`;
}

/**
 * Whose return the figure is: every holding in the currency, or the part that could be counted. A figure for part
 * of a book never reads as the whole: "Part of your AUD holdings (62% of their value)".
 */
export function coverWords(row: Comparison): string {
  if (row.leftOut.length === 0) return `Your ${row.currency} holdings`;
  if (row.coveredPct === null) return `Part of your ${row.currency} holdings`;
  const share = Math.floor(row.coveredPct);
  return `Part of your ${row.currency} holdings (${share < 1 ? 'under 1' : share}% of their value)`;
}

/** More names than this for one reason and the sentence gives the first three and counts the rest: a broker file can leave out thirty. */
const NAMED = 4;
const list = (names: string[]) => {
  if (names.length > NAMED) return `${names.slice(0, 3).join(', ')} and ${names.length - 3} more`;
  return names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
};

/**
 * The names left out and why, as one sentence, or null when nothing was:
 * "Left out: CBA.AX and BHP.AX (no purchase date); part of NVDA (bought before the index figures start, 4 Jan 2022)."
 * `fund` is the row's `withDividends`: the money is then set against the fund, so it is the fund's figures that start too late.
 */
export function leftOutWords(leftOut: LeftOut[], seriesFrom: string | null, fund = false): string | null {
  if (leftOut.length === 0) return null;
  const figures = fund ? 'fund figures' : 'index figures';
  const why: Record<LeftOutReason, string> = {
    unclear: SHARES_UNCLEAR,
    price: 'no price',
    checking: 'checking for a split',
    split: 'split not checked',
    cost: 'no cost saved',
    date: 'no purchase date',
    early: seriesFrom ? `bought before the ${figures} start, ${dayWords(seriesFrom)}` : `bought before the ${figures} start`,
  };
  const groups: Array<{ reason: LeftOutReason; partly: boolean; names: string[] }> = [];
  for (const row of leftOut) {
    const group = groups.find((g) => g.reason === row.reason && g.partly === row.partly);
    if (group) group.names.push(row.symbol);
    else groups.push({ reason: row.reason, partly: row.partly, names: [row.symbol] });
  }
  return `Left out: ${groups.map((g) => `${g.partly ? 'part of ' : ''}${list(g.names)} (${why[g.reason]})`).join('; ')}.`;
}

/** Why a currency has no comparison, in one sentence. */
export function notComparedWords(row: NotCompared): string {
  if (row.unread) return `The ${row.index} could not be read, so your ${row.currency} holdings are not set against it.`;
  return `No return against the ${row.index} for your ${row.currency} holdings: none could be counted.`;
}
