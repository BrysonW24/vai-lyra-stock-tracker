/**
 * The whole-portfolio frame: how concentrated the book is by name and by theme, how much of it is
 * priced in each currency (in Australian dollars), and how the same money would have gone in a
 * market index. Figures only - it says what is, never what to do.
 */
import { currencyOf, hasCost, isPriced, uniqueNames } from '@/lib/portfolio-totals';
import { WORLD_INSTRUMENTS, WORLD_THEMES } from '@/lib/world/instruments';
import type { ActionsBySymbol } from '@/lib/request-holding-actions';
import type { PortfolioHolding } from '@/types/scanner';

/** The wide themes only: the AI chain steps are parts of "AI" and would repeat it. */
const WIDE_THEMES = ['ai', 'chips', 'robotics', 'quantum', 'cybersecurity'];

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
  const themesOf = (symbol: string): string[] => WORLD_INSTRUMENTS.find((i) => i.symbol === symbol)?.themes?.filter((id) => WIDE_THEMES.includes(id)) ?? [];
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
}

const INDEX_NAME = { USD: 'S&P 500', AUD: 'ASX 200' } as const;
/** Funds anyone could have bought instead. Their closes come with dividends put back in (/api/portfolio/frame). */
export const FUND = { USD: { symbol: 'SPY', name: 'S&P 500 fund (SPY)' }, AUD: { symbol: 'STW.AX', name: 'ASX 200 fund (STW)' } } as const;

type ByCurrency = Partial<Record<'USD' | 'AUD', IndexSeries | null>>;

/** The close on that day, or the last one before it. Null when the series starts later. */
function closeAt(series: IndexSeries, date: string): number | null {
  let found: number | null = null;
  for (let i = 0; i < series.dates.length && series.dates[i]! <= date; i++) found = series.closes[i]!;
  return found;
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
  const skipped: PortfolioHolding[] = [];
  let since = '';
  for (const holding of rows) {
    const paid = holding.averagePrice * holding.quantity + (holding.brokerageFee ?? 0);
    const then = holding.purchaseDate ? closeAt(series, holding.purchaseDate) : null;
    if (!isPriced(holding) || !then || !hasCost(holding) || holding.splitCheck) {
      skipped.push(holding);
      continue;
    }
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
    skipped: uniqueNames(skipped).length,
  };
}

/** Under half a point either way reads as level: day-to-day price moves are bigger than that. */
const LEVEL_PTS = 0.5;

/** The comparison in one line: "2.1 points behind an S&P 500 fund (SPY)". */
export function gapWords(row: Comparison): string {
  if (Math.abs(row.gapPts) < LEVEL_PTS) return `About level with the ${row.index}`;
  return `${Math.abs(row.gapPts).toFixed(1)} points ${row.gapPts > 0 ? 'ahead of' : 'behind'} the ${row.index}`;
}
