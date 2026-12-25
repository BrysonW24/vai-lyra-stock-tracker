/**
 * A company's last few years of annual figures out of SEC "company facts" - pure.
 *
 * parse.ts keeps the newest year only. A fair-value estimate (src/lib/fair-value) needs the years before it too, with
 * the same rules: US dollars under US accounting rules, periods keyed by their last day, the latest filing of a period
 * wins, and a figure the filings do not carry is null, never zero and never carried over from another year.
 */
import { CAPEX, CASH, COST, NET_INCOME, OPERATING_CASH, REVENUE, SHARES, annual, days, isPart, type CompanyFacts, type Point } from './parse';

export interface YearFigures {
  /** The fiscal year's last day, YYYY-MM-DD. */
  periodEnd: string;
  sales: number | null;
  grossProfit: number | null;
  netIncome: number | null;
  /** Cash from operations less spending on plant and equipment. */
  freeCash: number | null;
  /** Pay given in shares: a cost that the cash figure leaves out. */
  stockPay: number | null;
  /** The year's average diluted share count, as written in the report filed on `sharesFiled`. */
  dilutedShares: number | null;
  /** The share count is on the basis of this day: a split after it is not in it yet. */
  sharesFiled: string | null;
}

export interface AccountsHistory {
  /** Oldest first, one a year with no year missing between them. */
  years: YearFigures[];
  /** The day the report carrying the newest year was filed, and its form. */
  filed: string;
  form: string;
  /** At the newest year's end. */
  cash: number | null;
  /** Everything borrowed, the part due within a year included. Null when the filing gives no long-term debt figure. */
  debt: number | null;
}

/** Five year-ends for the ratios. */
export const HISTORY_YEARS = 5;
const STOCK_PAY = ['ShareBasedCompensation', 'AllocatedShareBasedCompensationExpense'];
/** A year between two year-ends, 52 and 53 week years included. A company that moved its year-end starts again there. */
const YEAR_GAP = [350, 380] as const;
/** Two sales tags closer than this are the same figure. */
const SAME = 1.005;

const near = (a: string, b: string) => Math.abs(days(a, b)) <= 7;
const pointAt = (series: Point[][], end: string): Point | undefined => {
  for (const points of series) {
    const point = points.find((entry) => near(entry.end, end));
    if (point) return point;
  }
  return undefined;
};

/**
 * Total sales for each year-end, from the latest report that gives the year. A company can file a part of its sales under
 * one tag and the total under another, and which is which differs, so the largest figure in that report is the total. When
 * the report gives a year only under a tag that is a part in another year, or was a part in an older report, the year's
 * total is not known. Tags are never compared across reports: a company that sold a division restates its older years, and
 * the old total is larger.
 */
function salesByYear(facts: CompanyFacts, ends: string[]): Array<Point | null> {
  const series = REVENUE.map((concept) => annual(facts, concept));
  const found = ends.map((end) => {
    const points = series.map((tag) => tag.find((entry) => near(entry.end, end)));
    const latest = points.reduce((filed, point) => (point && point.filed > filed ? point.filed : filed), '');
    return points.map((point) => (point && point.filed === latest ? point : null));
  });
  const byTag = found.map((points) => points.map((point) => point?.val ?? null));
  const largest = (values: Array<number | null>) => values.reduce<number | null>((most, value) => (value === null ? most : most === null ? value : Math.max(most, value)), null);
  return byTag.map((own, year) => {
    const total = largest(own);
    const chosen = own.indexOf(total);
    if (total === null || own.some((value, tag) => value === null && isPart(facts, REVENUE[chosen]!, REVENUE[tag]!))) return null;
    const onlyPart = byTag.some((other) => {
      const same = largest(other.map((value, tag) => (own[tag] === null ? null : value)));
      const all = largest(other);
      return same !== null && all !== null && all > same * SAME;
    });
    return onlyPart ? null : found[year]![chosen]!;
  });
}

/**
 * Long-term debt with the part due within a year, plus short-term borrowings. Null without a long-term figure. The part due
 * within a year is often filed a second time inside short-term borrowings (AMD files 874m under both; Analog Devices' 1,681m
 * is 1,343m of it plus commercial paper), so borrowings at least that large are read as holding it, and it counts once.
 */
function totalDebt(held: (concepts: string[]) => number | null): number | null {
  const whole = held(['LongTermDebt']);
  const later = held(['LongTermDebtNoncurrent']);
  if (whole === null && later === null) return null;
  const due = held(['LongTermDebtCurrent']) ?? (whole !== null && later !== null ? Math.max(whole - later, 0) : 0);
  const borrowed = held(['ShortTermBorrowings']);
  const short = borrowed === null ? (held(['CommercialPaper']) ?? 0) : borrowed >= due ? borrowed - due : borrowed;
  return (whole ?? later! + due) + short;
}

/** The last year-ends the accounts give, oldest first, with no year missing between them. Empty without a US-dollar annual figure. */
function yearEnds(all: Point[], maxYears: number): string[] {
  const newest = all[0];
  if (!newest) return [];
  const ends = [newest.end];
  for (const { end } of all) {
    const gap = days(end, ends.at(-1)!);
    if (gap > YEAR_GAP[1] || ends.length === maxYears) break;
    if (gap >= YEAR_GAP[0]) ends.push(end);
  }
  return ends.reverse();
}

/** One year's total sales and the filing it was read from. `sales` is null, and there is no filing, when the total is not known. */
export interface SalesYear {
  /** The fiscal year's last day, YYYY-MM-DD. */
  periodEnd: string;
  /** US dollars. */
  sales: number | null;
  filing: { form: string; filed: string; accession: string | null } | null;
}

/** Total sales for each of the last years, oldest first, by the same rules as `accountsHistory`. */
export function salesYears(facts: CompanyFacts, maxYears = HISTORY_YEARS): SalesYear[] {
  const all = [...REVENUE, ...NET_INCOME].flatMap((concept) => annual(facts, concept)).sort((a, b) => b.end.localeCompare(a.end));
  const ends = yearEnds(all, maxYears);
  return salesByYear(facts, ends).map((point, i): SalesYear => ({
    periodEnd: ends[i]!,
    sales: point?.val ?? null,
    filing: point ? { form: point.form, filed: point.filed, accession: point.accn ?? null } : null,
  }));
}

/** Null when there is no US-dollar annual figure at all. How old the newest year may be is the caller's rule. */
export function accountsHistory(facts: CompanyFacts, maxYears = HISTORY_YEARS): AccountsHistory | null {
  const read = (concepts: string[], unit = 'USD') => concepts.map((concept) => annual(facts, concept, unit)).filter((points) => points.length > 0);
  const sales = read(REVENUE);
  const income = read(NET_INCOME);
  const all = [...sales, ...income].flat().sort((a, b) => b.end.localeCompare(a.end));
  const newest = all[0];
  if (!newest) return null;

  const ends = yearEnds(all, maxYears);
  const cost = read(COST);
  const gross = read(['GrossProfit']);
  const operating = read(OPERATING_CASH);
  const spending = read(CAPEX);
  const stockPay = read(STOCK_PAY);
  const shares = read(SHARES, 'shares');
  const totals = salesByYear(facts, ends).map((point) => point?.val ?? null);
  const years = ends.map((periodEnd, i): YearFigures => {
    const valueOf = (series: Point[][]) => pointAt(series, periodEnd)?.val ?? null;
    const total = totals[i]!;
    const costs = valueOf(cost);
    const cashIn = valueOf(operating);
    const spent = valueOf(spending);
    const count = pointAt(shares, periodEnd);
    return {
      periodEnd,
      sales: total,
      grossProfit: valueOf(gross) ?? (total !== null && costs !== null ? total - costs : null),
      netIncome: valueOf(income),
      freeCash: cashIn !== null && spent !== null ? cashIn - spent : null,
      stockPay: valueOf(stockPay),
      dilutedShares: count && count.val > 0 ? count.val : null,
      sharesFiled: count && count.val > 0 ? count.filed : null,
    };
  });

  const end = newest.end;
  const held = (concepts: string[]) => pointAt(read(concepts), end)?.val ?? null;
  const report = [...sales, ...income].flat().filter((point) => near(point.end, end)).sort((a, b) => a.filed.localeCompare(b.filed)).at(-1)!;
  return {
    years,
    filed: report.filed,
    form: report.form,
    cash: held(CASH),
    debt: totalDebt(held),
  };
}
