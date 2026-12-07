/**
 * The whole-portfolio frame: how concentrated the book is by name and by theme, how much of it is
 * priced in each currency (in Australian dollars), and how the same money would have gone in a
 * market index. Figures only - it says what is, never what to do.
 */
import { hasCost, isPriced } from '@/lib/portfolio-totals';
import { WORLD_INSTRUMENTS, WORLD_THEMES } from '@/lib/world/instruments';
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
  const leftOut: string[] = [];
  const valued: Array<{ symbol: string; currency: string; aud: number }> = [];
  for (const holding of holdings) {
    const currency = holding.currency ?? 'USD';
    const rate = currency === 'AUD' ? 1 : currency === 'USD' ? audPerUsd : null;
    if (!isPriced(holding) || rate === null) leftOut.push(holding.symbol);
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
    leftOut,
  };
}

/** Daily closes of an index, oldest first. */
export interface IndexSeries {
  dates: string[];
  closes: number[];
}

export interface Comparison {
  currency: 'USD' | 'AUD';
  index: string;
  yoursPct: number;
  indexPct: number;
  /** The trading day of the latest index figure used. While that market is open it is not yet a close. */
  indexDate: string;
  counted: number;
  /** In this currency but without a price, a purchase date, or a date the series reaches. */
  skipped: number;
}

const INDEX_NAME = { USD: 'S&P 500', AUD: 'ASX 200' } as const;

/** The close on that day, or the last one before it. Null when the series starts later. */
function closeAt(series: IndexSeries, date: string): number | null {
  let found: number | null = null;
  for (let i = 0; i < series.dates.length && series.dates[i]! <= date; i++) found = series.closes[i]!;
  return found;
}

/**
 * Each holding's cost put into the index of its own currency on its purchase date, against what the
 * holding is worth now. Same currency on both sides, so no exchange rate enters the comparison.
 */
export function compareWithIndex(holdings: PortfolioHolding[], indices: Partial<Record<'USD' | 'AUD', IndexSeries | null>>): Comparison[] {
  const out: Comparison[] = [];
  for (const currency of ['USD', 'AUD'] as const) {
    const series = indices[currency];
    const rows = holdings.filter((holding) => (holding.currency ?? 'USD') === currency);
    if (!series?.closes.length || rows.length === 0) continue;
    const latest = series.closes[series.closes.length - 1]!;
    let cost = 0;
    let value = 0;
    let indexValue = 0;
    let counted = 0;
    for (const holding of rows) {
      const paid = holding.averagePrice * holding.quantity + (holding.brokerageFee ?? 0);
      const then = holding.purchaseDate ? closeAt(series, holding.purchaseDate) : null;
      if (!isPriced(holding) || !then || !hasCost(holding) || holding.splitCheck) continue;
      cost += paid;
      value += holding.marketValue;
      indexValue += paid * (latest / then);
      counted++;
    }
    if (counted) {
      out.push({ currency, index: INDEX_NAME[currency], yoursPct: (value / cost - 1) * 100, indexPct: (indexValue / cost - 1) * 100, indexDate: series.dates[series.dates.length - 1]!, counted, skipped: rows.length - counted });
    }
  }
  return out;
}
