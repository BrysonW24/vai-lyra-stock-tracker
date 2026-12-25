/**
 * How a company makes money, for its own page: the newest quarter beside the same quarter a year earlier, profit a
 * share, and sales by year - pure. Every figure is US dollars as filed with the SEC, and carries its period and filing.
 *
 * Sales and profit come from the kept quarters (./quarters.ts), which hold each figure as first reported. A comparison
 * needs both sides on one footing, so here each side is as its latest filing gives it: a company that sold a division
 * gives last year's quarter again without it.
 *
 * Profit a share is only ever compared inside one filing. A share split changes the older figure, and the filing
 * that gives the newer one gives the older one again on the same share count; two filings may not. A company does
 * not have to file its last quarter's profit a share on its own, and a year less nine months is not it (the share count moves),
 * so there the full year stands beside the year before.
 */
import { againstYearEarlier, days, newestPeriodEnd, QUARTER_DAYS, rowsOf, within, YEAR_DAYS, type Quarter, type QuarterFigure } from './quarters';
import type { CompanyFacts } from './parse';

export interface Filing {
  form: string;
  /** The day it was filed, YYYY-MM-DD. */
  filed: string;
  accession: string;
}

/** One measure now and a year earlier, both in US dollars. */
export interface AgainstYearEarlier {
  now: number;
  before: number;
}

export interface PerShare extends AgainstYearEarlier {
  /** Whether the two are quarters or, where the last quarter is not filed on its own, full years. */
  span: 'quarter' | 'year';
  periodEnd: string;
  beforeEnd: string;
  /** The one filing that gives both, on its own share count. */
  filing: Filing;
}

export interface QuarterMoney {
  periodEnd: string;
  beforeEnd: string;
  /** Null when either side is not known. */
  sales: AgainstYearEarlier | null;
  /** Below nought is a loss. */
  profit: AgainstYearEarlier | null;
  /** The filings the figures were read from, newest first, each once. */
  filings: Filing[];
  /** A company's last quarter is the year less its first nine months. The nine-month reports taken away; empty for a quarter filed on its own. */
  nineMonths: Filing[];
}

/** Diluted, and the one figure a company in loss files when the two are the same. */
const PER_SHARE = ['EarningsPerShareDiluted', 'EarningsPerShareBasicAndDiluted'];
/** A quarter that ended longer ago than this is history: the next one's report is due well inside it. */
export const QUARTER_MAX_AGE_DAYS = 220;

/** Profit a share for the newest period, beside a year earlier, or null when no one filing gives both. */
export function profitAShare(facts: CompanyFacts): PerShare | null {
  const newest = newestPeriodEnd(facts);
  if (!newest) return null;
  for (const [span, length] of [['quarter', QUARTER_DAYS], ['year', YEAR_DAYS]] as const) {
    for (const tag of PER_SHARE) {
      const rows = rowsOf(facts, tag, 'USD/shares').filter((row) => within(days(row.start, row.end), length));
      const filings = [...new Set(rows.filter((row) => row.end === newest).sort((a, b) => b.filed.localeCompare(a.filed)).map((row) => row.accession))];
      for (const accession of filings) {
        const own = rows.filter((row) => row.accession === accession);
        const now = own.filter((row) => row.end === newest);
        const before = own.filter((row) => within(days(row.end, newest), YEAR_DAYS));
        // Two figures for one period in one filing: which is the total is not known.
        if (new Set(now.map((row) => row.val)).size !== 1 || new Set(before.map((row) => `${row.end}|${row.val}`)).size !== 1) continue;
        // A later filing gave the newest figure again as another, with no year earlier beside it: this pair is out of date.
        if (rows.some((row) => row.end === newest && row.accession === filings[0] && row.val !== now[0]!.val)) return null;
        const { form, filed } = now[0]!;
        return { span, now: now[0]!.val, before: before[0]!.val, periodEnd: newest, beforeEnd: before[0]!.end, filing: { form, filed, accession } };
      }
    }
  }
  return null;
}

/** A figure as its latest filing gives it, with that filing; null when it was restated to an amount not known. */
function latest(figure: QuarterFigure | null): { value: number; filing: Filing; nineMonths?: string } | null {
  if (!figure) return null;
  const from = figure.revisions?.at(-1) ?? figure;
  if (from.value === null) return null;
  return { value: from.value, filing: { form: from.form, filed: from.filed, accession: from.accession }, nineMonths: from.derivedFrom?.nineMonthsAccession };
}

/** The nine-month reports that last quarters were worked out from, by accession: a quarter keeps only their number. */
export function nineMonthReports(facts: CompanyFacts, quarters: Quarter[]): Record<string, Filing> {
  const wanted = new Set(quarters.flatMap((quarter) => [quarter.sales, quarter.netIncome]).flatMap((figure) => (figure ? [figure, ...(figure.revisions ?? [])] : [])).flatMap((from) => from.derivedFrom?.nineMonthsAccession ?? []));
  const found: Record<string, Filing> = {};
  if (!wanted.size) return found;
  for (const tag of Object.keys(facts.facts?.['us-gaap'] ?? {})) {
    for (const { accession, form, filed } of rowsOf(facts, tag)) if (wanted.has(accession)) found[accession] = { form, filed, accession };
  }
  return found;
}

/** The newest quarter's sales and profit beside a year earlier, or null when it is not known, has no year earlier, or is old. */
export function quarterMoney(quarters: Quarter[], newestEnd: string | null, nowMs: number, reports: Record<string, Filing> = {}): QuarterMoney | null {
  const pair = againstYearEarlier(quarters, newestEnd);
  if (!pair || (nowMs - Date.parse(pair.latest.periodEnd)) / 86_400_000 > QUARTER_MAX_AGE_DAYS) return null;
  const used = new Map<string, Filing>();
  const nineMonths = new Set<string>();
  const both = (measure: 'sales' | 'netIncome'): AgainstYearEarlier | null => {
    const now = latest(pair.latest[measure]);
    const before = latest(pair.yearEarlier[measure]);
    if (!now || !before) return null;
    for (const side of [now, before]) {
      used.set(side.filing.accession, side.filing);
      if (side.nineMonths) nineMonths.add(side.nineMonths);
    }
    return { now: now.value, before: before.value };
  };
  const sales = both('sales');
  const profit = both('netIncome');
  if (!sales && !profit) return null;
  return {
    periodEnd: pair.latest.periodEnd,
    beforeEnd: pair.yearEarlier.periodEnd,
    sales,
    profit,
    filings: [...used.values()].sort((a, b) => b.filed.localeCompare(a.filed)),
    nineMonths: [...nineMonths].map((accession) => reports[accession] ?? { form: '10-Q', filed: '', accession }),
  };
}
