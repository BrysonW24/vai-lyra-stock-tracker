import { dayWords, usdShort, type NewItem } from '@/components/tickers/what-is-new';
import { writtenDay } from '@/lib/local-day';
import { isAccession } from '@/lib/sec/filing-accession';
import { filingUrl, type IndexedFiling } from '@/lib/sec/filing-index';
import { againstYearEarlier, type Quarter, type QuarterFigure } from '@/lib/sec/quarters';

/**
 * The results row under "What is new" (mockups/ticker-v3.html, frame 1f): "Sales up 22% on a year earlier", from the
 * quarters kept out of the company's own SEC reports. Pure.
 *
 * - The two figures are on one footing. A year-earlier quarter the company has since restated is read at the figure
 *   it gave last, up to the report the newest quarter came in. Where that figure is not known, or the newest quarter
 *   itself was restated, there is no fair comparison and no row.
 * - The day is the day the report was filed, and the row says so: many companies announce results earlier.
 * - No row says the price moved because of the results.
 */
export interface KeptQuarters {
  cik: number;
  quarters: Quarter[];
  newestEnd: string | null;
}

/** The longest usual wait between two reports: a small company's third quarter in mid November to its year at the end of March. */
const LATEST_FOR_DAYS = 140;
const DAY_MS = 86_400_000;

/** The year-earlier figure as the company last gave it by `filed`, or null when a restatement left it not known. */
function onTheSameFooting(figure: QuarterFigure, filed: string): number | null {
  const last = (figure.revisions ?? []).filter((revision) => revision.filed <= filed).at(-1);
  return last ? last.value : figure.value;
}

function salesWords(now: number, before: number): string {
  const percent = Math.round(((now - before) / before) * 100);
  if (percent === 0) return 'Sales about the same as a year earlier';
  return `Sales ${percent > 0 ? 'up' : 'down'} ${Math.abs(percent).toLocaleString('en-US')}% on a year earlier`;
}

/** The newest results while they are still news: the row on the stock page. */
export function resultsItem(kept: KeptQuarters | null, filings: readonly IndexedFiling[], now: Date): NewItem | null {
  const newest = newestResults(kept, filings);
  return newest && now.getTime() - Date.parse(`${newest.day}T00:00:00Z`) <= LATEST_FOR_DAYS * DAY_MS ? newest : null;
}

/**
 * Each earlier quarter beside the same quarter a year before it, newest first, for the full list of events. A quarter first
 * seen beside a later one, in that one's report, has no report of its own here, so its day is not known and it has no row.
 */
export function olderResults(kept: KeptQuarters | null, filings: readonly IndexedFiling[]): NewItem[] {
  return (kept?.quarters ?? [])
    .filter((quarter) => quarter.periodEnd !== kept!.newestEnd && quarter.fiscalYear !== null)
    .map((quarter) => newestResults({ ...kept!, quarters: kept!.quarters.filter((other) => other.periodEnd <= quarter.periodEnd), newestEnd: quarter.periodEnd }, filings))
    .filter((item): item is NewItem => item !== null)
    .reverse();
}

/** The newest quarter kept, however long ago it was filed. */
export function newestResults(kept: KeptQuarters | null, filings: readonly IndexedFiling[]): NewItem | null {
  const pair = kept && againstYearEarlier(kept.quarters, kept.newestEnd);
  const sales = pair?.latest.sales;
  const earlier = pair?.yearEarlier.sales;
  if (!kept || !sales || !earlier || sales.revisions?.length || !isAccession(sales.accession)) return null;
  const before = onTheSameFooting(earlier, sales.filed);
  const value = usdShort(sales.value);
  if (before === null || before <= 0 || !value) return null;
  const filing = filings.find((entry) => entry.accession === sales.accession);
  const { periodEnd } = pair.latest;
  return {
    id: `results:${sales.filed}:${sales.accession}`,
    kind: 'results',
    title: salesWords(sales.value, before),
    // A quarter that ended the year before it was filed says so: "Results to 31 Dec 2025 · filed 12 Feb".
    meta: `Results to ${periodEnd.slice(0, 4) === sales.filed.slice(0, 4) ? dayWords(periodEnd) : writtenDay(periodEnd)} · filed ${dayWords(sales.filed)}`,
    value,
    // The report itself, or its page on SEC's site when the filing list has not been read.
    href: filing ? filingUrl(kept.cik, filing) : `https://www.sec.gov/Archives/edgar/data/${kept.cik}/${sales.accession.replace(/-/g, '')}/${sales.accession}-index.htm`,
    day: sales.filed,
    // A filing day with no time: SEC's own time for it has a zone Lyra has not checked.
    dated: { kind: 'published', day: sales.filed },
  };
}
