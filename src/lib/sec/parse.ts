/**
 * One company's latest annual figures out of SEC EDGAR "company facts" - pure.
 *
 * Every figure comes from the same fiscal year: the newest one the company has filed revenue for (net
 * income when it files none). A figure the filing does not carry for that year is null, never carried
 * over from another year and never zero. Only US-dollar facts under US accounting rules are read, so a
 * company that reports in another currency or standard gives no figures rather than converted ones.
 *
 * The dating rules follow workers/emerging_winner/edgar_source.py: periods are keyed by their END
 * date (a filing's `fy` is the filing's year, also on the older periods it restates), a flow must
 * cover about a year, and the latest filing of a period wins.
 */

export interface FactRow {
  start?: string;
  end?: string;
  val?: number;
  filed?: string;
  form?: string;
  fp?: string;
  /** The filing's own number at SEC. */
  accn?: string;
}

export interface CompanyFacts {
  facts?: Record<string, Record<string, { units?: Record<string, FactRow[]> }>>;
}

/** Money in US dollars; growth and margins in percent. */
export interface AnnualFigures {
  /** The fiscal year's last day, YYYY-MM-DD. */
  periodEnd: string;
  /** The day the annual report carrying these figures was filed. */
  filed: string;
  form: string;
  revenue: number | null;
  revenueGrowth: number | null;
  grossMargin: number | null;
  operatingMargin: number | null;
  netIncome: number | null;
  freeCashFlow: number | null;
  cash: number | null;
  longTermDebt: number | null;
  /**
   * Change in the average diluted share count on the year before, in percent, as the newest report restates both (so a
   * split does not read as new shares). Left out when either year is missing, and on readings kept from before it was read.
   */
  sharesGrowth?: number;
}

const ANNUAL_FORMS = new Set(['10-K', '10-K/A', '10-KT', '20-F', '20-F/A', '40-F', '40-F/A']);
const DAY_MS = 86_400_000;
/** The next annual report is due well within this; older figures are history, not the latest. */
export const MAX_AGE_DAYS = 550;

/**
 * A company can file a part of its sales under one of these and the total under another, and which is which
 * differs: Affirm's contract sales are a third of its Revenues, NetApp's Revenues leave out a part of its
 * contract sales. So for one period the largest is the total, whatever its tag (`totalSales`).
 */
export const REVENUE = ['RevenueFromContractWithCustomerExcludingAssessedTax', 'Revenues', 'RevenueFromContractWithCustomerIncludingAssessedTax', 'SalesRevenueNet'];
export const COST = ['CostOfRevenue', 'CostOfGoodsAndServicesSold'];
export const NET_INCOME = ['NetIncomeLoss', 'ProfitLoss'];
export const OPERATING_CASH = ['NetCashProvidedByUsedInOperatingActivities', 'NetCashProvidedByUsedInOperatingActivitiesContinuingOperations'];
export const CAPEX = ['PaymentsToAcquirePropertyPlantAndEquipment', 'PaymentsToAcquireProductiveAssets'];
export const SHARES = ['WeightedAverageNumberOfDilutedSharesOutstanding'];
export const CASH = ['CashAndCashEquivalentsAtCarryingValue', 'CashCashEquivalentsRestrictedCashAndRestrictedCashEquivalents'];

export interface Point {
  end: string;
  filed: string;
  form: string;
  val: number;
  /** The filing's own number at SEC, where the file gives one. */
  accn?: string;
}

export const days = (from: string, to: string) => (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS;

/** A concept's annual points, one per period end, oldest first. */
export function annual(facts: CompanyFacts, concept: string, unit = 'USD'): Point[] {
  const byEnd = new Map<string, Point>();
  for (const row of facts.facts?.['us-gaap']?.[concept]?.units?.[unit] ?? []) {
    const { start, end, val, filed = '', form = '', accn } = row;
    if (!ANNUAL_FORMS.has(form) || row.fp !== 'FY' || !end || typeof val !== 'number' || !Number.isFinite(val)) continue;
    if (start) {
      const length = days(start, end);
      if (!(length >= 330 && length <= 400)) continue;
    }
    const kept = byEnd.get(end);
    if (!kept || filed >= kept.filed) byEnd.set(end, { end, filed, form, val, ...(accn ? { accn } : {}) });
  }
  return [...byEnd.values()].sort((a, b) => a.end.localeCompare(b.end));
}

/** The concept that reaches the newest period - issuers move between tags; ties go to list order. */
function freshest(facts: CompanyFacts, concepts: string[]): Point[] {
  let best: Point[] = [];
  for (const concept of concepts) {
    const series = annual(facts, concept);
    if (series.length && (!best.length || series[series.length - 1]!.end > best[best.length - 1]!.end)) best = series;
  }
  return best;
}

/**
 * True when `own` is only a part of `other`: the newest annual report that gives both for one year, however long ago, gives
 * `other` more. The newest one decides, so two tags that have since come to the same figure are both the total.
 */
export function isPart(facts: CompanyFacts, own: string, other: string): boolean {
  const years = (concept: string) =>
    (facts.facts?.['us-gaap']?.[concept]?.units?.USD ?? []).filter((row) => row.start && row.end && ANNUAL_FORMS.has(row.form ?? '') && days(row.start, row.end) >= 330 && typeof row.val === 'number');
  const id = (row: FactRow) => `${row.filed}|${row.end}|${row.form}|${row.start}`;
  const mine = new Map(years(own).map((row) => [id(row), row.val!]));
  const newest = years(other).filter((row) => mine.has(id(row))).sort((a, b) => id(a).localeCompare(id(b))).at(-1);
  return newest !== undefined && newest.val! > mine.get(id(newest))!;
}

/**
 * The sales tag that reaches the newest year, and of those that do, the one with the largest figure for it. None when
 * that tag is only a part of another, which stopped sooner: the total for the newest year is not known.
 */
function totalSales(facts: CompanyFacts): Point[] {
  const all = REVENUE.map((concept) => ({ concept, series: annual(facts, concept) })).filter(({ series }) => series.length > 0);
  const newest = all.map(({ series }) => series.at(-1)!.end).sort().at(-1);
  if (!newest) return [];
  const current = all.filter(({ series }) => series.at(-1)!.end === newest);
  const best = current.reduce((a, b) => (b.series.at(-1)!.val > a.series.at(-1)!.val ? b : a));
  return all.some((entry) => !current.includes(entry) && isPart(facts, best.concept, entry.concept)) ? [] : best.series;
}

/** The value for the fiscal year ending `end` (a few days' slack for 52/53-week calendars), or null. */
function at(facts: CompanyFacts, concepts: string[], end: string): number | null {
  for (const concept of concepts) {
    const point = annual(facts, concept).find((entry) => Math.abs(days(entry.end, end)) <= 7);
    if (point) return point.val;
  }
  return null;
}

const share = (part: number | null, whole: number | null) => (part === null || whole === null || whole <= 0 ? null : (part / whole) * 100);

/** Both years must come from the same report: an older report counts shares from before a later split. */
function sharesGrowth(facts: CompanyFacts, end: string): number | null {
  const series = SHARES.flatMap((concept) => annual(facts, concept, 'shares'));
  const now = series.find((point) => Math.abs(days(point.end, end)) <= 7);
  const before = series.find((point) => days(point.end, end) >= 330 && days(point.end, end) <= 430);
  return now && before && before.val > 0 && now.filed === before.filed ? (now.val / before.val - 1) * 100 : null;
}

/** Null when there is no US-dollar annual figure recent enough to show. */
export function parseCompanyFacts(facts: CompanyFacts, nowMs: number): AnnualFigures | null {
  const revenueSeries = totalSales(facts);
  const incomeSeries = freshest(facts, NET_INCOME);
  const anchorSeries = revenueSeries.length && !(incomeSeries.length && days(revenueSeries.at(-1)!.end, incomeSeries.at(-1)!.end) > 200) ? revenueSeries : incomeSeries;
  const anchor = anchorSeries.at(-1);
  if (!anchor || (nowMs - Date.parse(`${anchor.end}T00:00:00Z`)) / DAY_MS > MAX_AGE_DAYS) return null;

  const revenue = anchorSeries === revenueSeries ? anchor.val : null;
  const prior = revenue === null ? undefined : revenueSeries.find((point) => days(point.end, anchor.end) >= 330 && days(point.end, anchor.end) <= 430);
  const cost = at(facts, COST, anchor.end);
  const gross = at(facts, ['GrossProfit'], anchor.end) ?? (revenue !== null && cost !== null ? revenue - cost : null);
  const operatingCash = at(facts, OPERATING_CASH, anchor.end);
  const capex = at(facts, CAPEX, anchor.end);
  const shares = sharesGrowth(facts, anchor.end);
  const noncurrent = at(facts, ['LongTermDebtNoncurrent'], anchor.end);

  return {
    periodEnd: anchor.end,
    filed: anchor.filed,
    form: anchor.form,
    revenue,
    revenueGrowth: prior && prior.val > 0 && revenue !== null ? (revenue / prior.val - 1) * 100 : null,
    grossMargin: share(gross, revenue),
    operatingMargin: share(at(facts, ['OperatingIncomeLoss'], anchor.end), revenue),
    netIncome: at(facts, NET_INCOME, anchor.end),
    freeCashFlow: operatingCash !== null && capex !== null ? operatingCash - capex : null,
    cash: at(facts, CASH, anchor.end),
    longTermDebt: at(facts, ['LongTermDebt'], anchor.end) ?? (noncurrent === null ? null : noncurrent + (at(facts, ['LongTermDebtCurrent'], anchor.end) ?? 0)),
    ...(shares === null ? {} : { sharesGrowth: shares }),
  };
}
