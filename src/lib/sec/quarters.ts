/**
 * A company's last quarters out of SEC EDGAR "company facts" - pure.
 *
 * Each figure is the one the company first reported for that quarter, tied to the filing it first
 * appeared in. When a later filing gives the same quarter a different figure (a restated comparative),
 * the first one stays the figure and the later one is listed beside it as a revision: it is never
 * swapped in. A fourth quarter is not filed on its own, so it is the year less the first nine months,
 * both under the same tag and from the same fiscal start. When a later filing restates either part, the
 * fourth quarter is listed as restated too, with its new figure once both parts are on the new footing.
 * Sales are the largest figure filed for the quarter: a company can file a part of them under another tag.
 * When the tag that holds the total gives no figure for a quarter, its sales are not known: the part is
 * never shown in its place. Only US-dollar facts under US accounting rules are read. No share price, no
 * calendar-quarter guessing, no currency conversion.
 */
import type { CompanyFacts, FactRow } from './parse';

type Row = FactRow & { fy?: number };

export interface Revision {
  /** Null on a worked-out fourth quarter when only one of its parts has been given again: it was restated, and to what is not known. */
  value: number | null;
  accession: string;
  filed: string;
  form: string;
  /** A fourth quarter: the later filings its restated figure is worked out from. */
  derivedFrom?: { yearAccession: string; nineMonthsAccession: string };
}

export interface QuarterFigure {
  /** As first reported. */
  value: number;
  /** The filing it first appeared in. */
  accession: string;
  filed: string;
  form: string;
  /** A fourth quarter: the year less the first nine months, both from filings named here. */
  derivedFrom?: { yearAccession: string; nineMonthsAccession: string };
  /** Later filings that gave this quarter another figure, oldest first. The first figure is still `value`. */
  revisions?: Revision[];
}

export const QUARTER_MEASURES = ['sales', 'grossProfit', 'operatingProfit', 'netIncome'] as const;
export type QuarterMeasure = (typeof QUARTER_MEASURES)[number];

/** How each measure is worked out, for printing beside it. */
export const MEASURE_WORDS: Record<QuarterMeasure, string> = {
  sales: 'Sales, as filed',
  grossProfit: 'Gross profit, as filed',
  operatingProfit: 'Operating profit, as filed',
  netIncome: 'Net income, as filed',
};

export interface Quarter extends Record<QuarterMeasure, QuarterFigure | null> {
  periodStart: string;
  periodEnd: string;
  /** The company's own fiscal year and quarter, from the report for this quarter. Null when the quarter was first seen as a comparative in a later report. */
  fiscalYear: number | null;
  fiscalQuarter: 1 | 2 | 3 | 4 | null;
}

const TAGS: Record<QuarterMeasure, string[]> = {
  sales: ['RevenueFromContractWithCustomerExcludingAssessedTax', 'Revenues', 'RevenueFromContractWithCustomerIncludingAssessedTax', 'SalesRevenueNet'],
  grossProfit: ['GrossProfit'],
  operatingProfit: ['OperatingIncomeLoss'],
  netIncome: ['NetIncomeLoss', 'ProfitLoss'],
};

export const MAX_QUARTERS = 8;
const DAY_MS = 86_400_000;
export const QUARTER_DAYS = [80, 100] as const;
const NINE_MONTH_DAYS = [260, 285] as const;
export const YEAR_DAYS = [350, 380] as const;
/** A report for a quarter is filed within this of its end; a figure first seen later than that came as a comparative. */
const TIMELY_DAYS = 100;

const ORIGINAL_FORMS = new Set(['10-Q', '10-K']);
const READ_FORMS = new Set(['10-Q', '10-K', '10-Q/A', '10-K/A']);
const isDay = (day: unknown): day is string => typeof day === 'string' && /^\d{4}-\d\d-\d\d$/.test(day) && Number.isFinite(Date.parse(day));
export const days = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS);
export const within = (n: number, [low, high]: readonly [number, number]) => n >= low && n <= high;

export interface Seen {
  start: string;
  end: string;
  val: number;
  filed: string;
  form: string;
  accession: string;
  fy: number | null;
  fp: string;
}

/** One tag's rows, in US dollars unless `unit` says otherwise, that carry a period, a figure and the filing they came from. */
export function rowsOf(facts: CompanyFacts, tag: string, unit = 'USD'): Seen[] {
  const out: Seen[] = [];
  for (const row of (facts.facts?.['us-gaap']?.[tag]?.units?.[unit] ?? []) as Row[]) {
    const { start, end, val, filed, form = '', accn } = row;
    if (!isDay(start) || !isDay(end) || !isDay(filed) || typeof val !== 'number' || !Number.isFinite(val)) continue;
    if (!READ_FORMS.has(form) || typeof accn !== 'string' || !accn) continue;
    out.push({ start, end, val, filed, form, accession: accn, fy: Number.isInteger(row.fy) ? row.fy! : null, fp: row.fp ?? '' });
  }
  return out;
}

interface Reported {
  first: Seen;
  /** Every filing that gives this period, oldest first, whether or not it changed the figure. */
  filings: Seen[];
  revisions: Revision[];
}

/**
 * The figure first reported for one period, with what later filings said instead. Null when the first
 * figure is not known: an amendment came first, one filing gives two figures, or two filings of one
 * day disagree and SEC's acceptance times (`accepted`, by accession) do not say which came first.
 */
function firstReported(rows: Seen[], accepted: Record<string, string>): Reported | null {
  const byFiling = new Map<string, Seen>();
  for (const row of rows) {
    const seen = byFiling.get(row.accession);
    if (seen && seen.val !== row.val) return null;
    byFiling.set(row.accession, row);
  }
  const key = (row: Seen) => accepted[row.accession] ?? '';
  const ordered = [...byFiling.values()].sort((a, b) => a.filed.localeCompare(b.filed) || key(a).localeCompare(key(b)));
  const first = ordered[0];
  if (!first || !ORIGINAL_FORMS.has(first.form)) return null;
  const sameDay = ordered.filter((row) => row.filed === first.filed);
  if (sameDay.some((row) => row.val !== first.val) && sameDay.some((row) => !accepted[row.accession])) return null;
  const revisions: Revision[] = [];
  let last = first.val;
  for (const row of ordered.slice(1)) {
    if (row.val === last) continue;
    revisions.push({ value: row.val, accession: row.accession, filed: row.filed, form: row.form });
    last = row.val;
  }
  return { first, filings: ordered, revisions };
}

interface Found {
  start: string;
  end: string;
  figure: QuarterFigure;
  fy: number | null;
  fp: string;
}

const figureOf = ({ first, revisions }: Reported): QuarterFigure => ({
  value: first.val, accession: first.accession, filed: first.filed, form: first.form, ...(revisions.length ? { revisions } : {}),
});

/**
 * What later filings did to a worked-out fourth quarter. Its new figure is known only when the year was given
 * again at or after the nine months' own restatement; a year on one footing less nine months on another is no quarter.
 * So when the year is restated once more after that, the quarter is not known until the nine months are given again too.
 */
function fourthQuarterRevisions(year: Reported, months: Reported): Revision[] {
  const changed = [...year.revisions, ...months.revisions].sort((a, b) => a.filed.localeCompare(b.filed)).at(-1);
  if (!changed) return [];
  const monthsChanged = months.revisions.at(-1);
  const joined = monthsChanged ? year.filings.findIndex((filing) => filing.filed >= monthsChanged.filed) : -1;
  if (joined < 0) return [{ ...changed, value: null }];
  const lastYear = year.filings.at(-1)!;
  const lastMonths = months.filings.at(-1)!;
  const restatedAgain = year.filings.slice(joined + 1).filter((filing, i) => filing.val !== year.filings[joined + i]!.val).at(-1);
  if (restatedAgain && lastMonths.filed < restatedAgain.filed) return [{ ...changed, value: null }];
  const value = lastYear.val - lastMonths.val;
  if (value === year.first.val - months.first.val) return [];
  return [{
    value, accession: lastYear.accession, filed: lastYear.filed, form: lastYear.form,
    derivedFrom: { yearAccession: lastYear.accession, nineMonthsAccession: lastMonths.accession },
  }];
}

/** Every quarter one tag gives, by period end: filed quarters, and fourth quarters worked out from the year. */
function quartersOf(facts: CompanyFacts, tag: string, accepted: Record<string, string>): Map<string, Found> {
  const periods = new Map<string, Seen[]>();
  for (const row of rowsOf(facts, tag)) {
    const id = `${row.start}|${row.end}`;
    periods.set(id, [...(periods.get(id) ?? []), row]);
  }
  const reported = [...periods.values()].flatMap((rows) => {
    const found = firstReported(rows, accepted);
    return found ? [{ ...found, start: rows[0]!.start, end: rows[0]!.end, length: days(rows[0]!.start, rows[0]!.end) }] : [];
  });

  const byEnd = new Map<string, Found | null>();
  // Two periods of quarter length ending on one day: which is the quarter is not known.
  const put = (found: Found) => void byEnd.set(found.end, byEnd.has(found.end) ? null : found);
  for (const period of reported.filter((entry) => within(entry.length, QUARTER_DAYS))) {
    put({ start: period.start, end: period.end, figure: figureOf(period), fy: period.first.fy, fp: period.first.fp });
  }
  for (const year of reported.filter((entry) => within(entry.length, YEAR_DAYS))) {
    if (byEnd.has(year.end)) continue;
    // Same tag, same fiscal start: the only subtraction made.
    const nine = reported.filter((entry) => entry.start === year.start && within(entry.length, NINE_MONTH_DAYS) && within(days(entry.end, year.end), QUARTER_DAYS));
    if (nine.length !== 1) continue;
    const [months] = nine;
    // Nine months restated before the year was filed: the year is on the new footing and the first figure is not.
    if (months!.revisions.some((revision) => revision.filed <= year.first.filed)) continue;
    const revisions = fourthQuarterRevisions(year, months!);
    const start = new Date(Date.parse(months!.end) + DAY_MS).toISOString().slice(0, 10);
    put({
      start, end: year.end, fy: year.first.fy, fp: year.first.fp === 'FY' ? 'Q4' : '',
      figure: {
        value: year.first.val - months!.first.val, accession: year.first.accession, filed: year.first.filed, form: year.first.form,
        derivedFrom: { yearAccession: year.first.accession, nineMonthsAccession: months!.first.accession },
        ...(revisions.length ? { revisions } : {}),
      },
    });
  }
  return new Map([...byEnd].filter((entry): entry is [string, Found] => entry[1] !== null));
}

/**
 * True when `hit`, from one sales tag, may be only a part of the quarter's sales, because another tag that gives no
 * figure for the quarter is larger. Either that tag has a larger figure filed for this quarter, or for the year it
 * closes, that could not be used; or one filing gives it the larger of the two for the same period. Within a year of this
 * quarter one such period is enough. Further back it takes two, as Zscaler once filed a single wrong figure as Revenues, in
 * 2018; and only since the two tags last gave the same figure, as from then on both are the total.
 */
function mayBePart(hit: Found, own: Seen[], other: Seen[]): boolean {
  const largest = (rows: Seen[], span: readonly [number, number]) => Math.max(...rows.filter((row) => row.end === hit.end && within(days(row.start, row.end), span)).map((row) => row.val));
  if (largest(other, QUARTER_DAYS) > hit.figure.value) return true;
  const ownYear = largest(own, YEAR_DAYS);
  if (Number.isFinite(ownYear) && largest(other, YEAR_DAYS) > ownYear) return true;
  const id = (row: Seen) => `${row.accession}|${row.start}|${row.end}`;
  const same = new Map(own.map((row) => [id(row), row.val]));
  const both = other.filter((row) => same.has(id(row))).sort((a, b) => `${a.filed}|${a.end}`.localeCompare(`${b.filed}|${b.end}`));
  const isLarger = (row: Seen) => row.val > same.get(id(row))!;
  if (both.some((row) => isLarger(row) && Math.abs(days(row.end, hit.end)) <= YEAR_DAYS[1])) return true;
  const sinceEqual = both.slice(both.map(isLarger).lastIndexOf(false) + 1);
  return new Set(sinceEqual.map((row) => row.end)).size > 1;
}

/**
 * The company's last quarters, oldest first, at most eight. `accepted` is SEC's acceptance time by
 * accession (./filing-index.ts), used only to order two filings of one day.
 */
export function quarterlyFigures(facts: CompanyFacts, accepted: Record<string, string> = {}): Quarter[] {
  const found = Object.fromEntries(QUARTER_MEASURES.map((measure) => [measure, TAGS[measure].map((tag) => quartersOf(facts, tag, accepted))])) as Record<QuarterMeasure, Map<string, Found>[]>;
  const salesRows = TAGS.sales.map((tag) => rowsOf(facts, tag));
  /** The tag may change between periods: of the tags that have the period, the first in the list gives it. */
  const pick = (measure: QuarterMeasure, end: string): Found | null => {
    const hits = found[measure].flatMap((byEnd, tag) => (byEnd.has(end) ? [{ hit: byEnd.get(end)!, tag }] : []));
    if (measure !== 'sales' || !hits.length) return hits[0]?.hit ?? null;
    // Two tags that start the quarter on different days: which span is the quarter is not known.
    if (hits.some(({ hit }) => hit.start !== hits[0]!.hit.start)) return null;
    // Of the sales figures for one span, the largest is the total; a smaller one is a part of it.
    const best = hits.reduce((a, b) => (b.hit.figure.value > a.hit.figure.value ? b : a));
    const silent = salesRows.filter((_, tag) => !hits.some((entry) => entry.tag === tag));
    return silent.some((rows) => mayBePart(best.hit, salesRows[best.tag]!, rows)) ? null : best.hit;
  };

  const ends = new Set<string>();
  for (const measure of ['sales', 'netIncome'] as const) for (const byEnd of found[measure]) for (const end of byEnd.keys()) ends.add(end);

  // A quarter with neither sales nor net income known has nothing to show, and takes no place among the eight.
  const anchored = [...ends].sort().flatMap((end) => {
    const anchor = pick('sales', end) ?? pick('netIncome', end);
    return anchor ? [{ end, anchor }] : [];
  });
  return anchored.slice(-MAX_QUARTERS).map(({ end, anchor }): Quarter => {
    const timely = days(end, anchor.figure.filed) <= TIMELY_DAYS;
    const quarter = /^Q[1-4]$/.test(anchor.fp) ? (Number(anchor.fp[1]) as 1 | 2 | 3 | 4) : null;
    const figure = (measure: QuarterMeasure) => {
      const hit = pick(measure, end);
      // A figure for another span ending the same day is not this quarter's.
      return hit && hit.start === anchor.start ? hit.figure : null;
    };
    return {
      periodStart: anchor.start, periodEnd: end,
      fiscalYear: timely && quarter !== null ? anchor.fy : null,
      fiscalQuarter: timely && anchor.fy !== null ? quarter : null,
      sales: figure('sales'), grossProfit: figure('grossProfit'), operatingProfit: figure('operatingProfit'), netIncome: figure('netIncome'),
    };
  });
}

/**
 * The last day of the newest period the company has reported sales or net income for, whether or not a quarter's
 * figure could be read from it. Kept beside the quarters, so a newest quarter that is not known can be told from none.
 */
export function newestPeriodEnd(facts: CompanyFacts): string | null {
  const ends = [...TAGS.sales, ...TAGS.netIncome].flatMap((tag) => rowsOf(facts, tag).filter((row) => days(row.start, row.end) >= QUARTER_DAYS[0]).map((row) => row.end));
  return ends.sort().at(-1) ?? null;
}

/**
 * The newest quarter beside the same quarter a year earlier, or null when either is missing. `newestEnd` is
 * `newestPeriodEnd`: when the newest quarter is not known, the one before it is never compared in its place.
 */
export function againstYearEarlier(quarters: Quarter[], newestEnd: string | null): { latest: Quarter; yearEarlier: Quarter } | null {
  const latest = quarters.at(-1);
  if (!latest || latest.periodEnd !== newestEnd) return null;
  const fits = quarters.filter((quarter) => within(days(quarter.periodEnd, latest.periodEnd), YEAR_DAYS));
  return fits.length === 1 ? { latest, yearEarlier: fits[0]! } : null;
}
