/**
 * A company's reports, indexed - pure.
 *
 * From SEC's filing list for one company: each annual and quarterly report and each results announcement,
 * with its accession number, the period it covers and when SEC accepted it. An amendment is tied to the
 * report it amends, a report to the one for the period before it, and a quarterly report to the same
 * quarter a year earlier. A tie is made only when exactly one report fits; otherwise none is made.
 *
 * Whose list it is has been checked before this is called (./identity.ts).
 */
import { archiveUrl, type Submissions } from './client';
import { isAccession } from './filing-accession';

export interface IndexedFiling {
  accession: string;
  /** As SEC writes it: "10-Q", "10-K/A". */
  form: string;
  /** The filing day SEC gives. An evening filing can carry the next business day. */
  filed: string;
  /** The last day of the period reported on (for a results announcement, the day of the event). Null when SEC gives none. */
  period: string | null;
  /**
   * When SEC accepted it, exactly as SEC's list writes it. It puts one company's filings in order;
   * its time zone has not been checked, so it is not shown as a clock time.
   */
  acceptedAt: string | null;
  doc: string;
  /** An amendment: the accession of the report it amends. */
  amends?: string;
  /** A report later amended: the amendments, oldest first. */
  amendedBy?: string[];
  /** The report for the period just before: the quarter before a quarterly report, the year before an annual one. */
  prior?: string;
  /** A quarterly report: the report for the same quarter a year earlier. */
  yearEarlier?: string;
}

/** How far back the index goes: twelve quarters, so each of the last eight has its year-earlier report. */
export const INDEX_DAYS = 1_150;
const MAX_FILINGS = 48;
const DAY_MS = 86_400_000;

const QUARTER_GAP = [77, 105] as const;
/** A year, including 52 and 53 week years. */
const YEAR_GAP = [350, 380] as const;

const isDay = (day: unknown): day is string =>
  typeof day === 'string' && /^\d{4}-\d\d-\d\d$/.test(day) && Number.isFinite(Date.parse(day)) && new Date(day).toISOString().startsWith(day);
const isTime = (time: unknown): time is string => typeof time === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d/.test(time) && isDay(time.slice(0, 10));
/** A file name in the filing's own folder, with SEC's optional viewer folder in front. */
const isDoc = (doc: unknown): doc is string => typeof doc === 'string' && /^(?:xsl[\w-]+\/)?[\w-][\w.-]*\.(?:html?|xml|txt)$/i.test(doc);

const baseForm = (form: string) => form.replace(/\/A$/, '');
const isAmendment = (form: string) => form.endsWith('/A');
const isResults = (items: string | undefined) => (items ?? '').split(',').some((item) => item.trim() === '2.02');
const daysBetween = (later: string, earlier: string) => Math.round((Date.parse(later) - Date.parse(earlier)) / DAY_MS);
const within = (days: number, [low, high]: readonly [number, number]) => days >= low && days <= high;

/** Did SEC accept `a` before `b`? Known only from two acceptance times, or from two different filing days. */
function acceptedBefore(a: IndexedFiling, b: IndexedFiling): boolean {
  if (a.acceptedAt && b.acceptedAt) return a.acceptedAt < b.acceptedAt;
  return a.filed < b.filed;
}
const orderKey = (filing: IndexedFiling) => filing.acceptedAt ?? filing.filed;

export type YearEarlierReport = { state: 'filed'; filing: IndexedFiling } | { state: 'none' } | { state: 'unknown' };

/**
 * The report for the same quarter a year before this one. `none` only when the index reached back past the
 * end of that quarter and lists no report for it; anything less is `unknown`, never said as none.
 */
export function yearEarlierReport(index: { filings: IndexedFiling[]; reach?: string | null }, accession: string): YearEarlierReport {
  const filing = index.filings.find((entry) => entry.accession === accession);
  if (!filing || filing.form !== '10-Q' || filing.period === null) return { state: 'unknown' };
  const tied = index.filings.find((entry) => entry.accession === filing.yearEarlier);
  if (tied) return { state: 'filed', filing: tied };
  // Something was filed for that quarter and could not be tied to it, or a report carries no period: not known.
  const quarterly = index.filings.filter((entry) => baseForm(entry.form) === '10-Q');
  if (quarterly.some((entry) => entry.period === null || within(daysBetween(filing.period!, entry.period), YEAR_GAP))) return { state: 'unknown' };
  const firstEnd = new Date(Date.parse(filing.period) - YEAR_GAP[1] * DAY_MS).toISOString().slice(0, 10);
  return index.reach && index.reach <= firstEnd ? { state: 'none' } : { state: 'unknown' };
}

export function filingUrl(cik: number, filing: Pick<IndexedFiling, 'accession' | 'doc'>): string {
  return archiveUrl(cik, filing.accession, filing.doc);
}

export interface ReachedIndex {
  filings: IndexedFiling[];
  /**
   * The first day from which every report filed is known to be in `filings`, or null when that is not known.
   * SEC's recent list is cut at about a thousand filings, so for a company that files often it can start
   * later than the index does. Before this day, a report that is not listed is not known to be missing.
   */
  reach: string | null;
}

/** One company's indexed reports, newest first. */
export function filingIndex(submissions: Submissions, nowMs: number): IndexedFiling[] {
  return reachedIndex(submissions, nowMs).filings;
}

/** The same, with how far back the list is whole. */
export function reachedIndex(submissions: Submissions, nowMs: number): ReachedIndex {
  const recent = submissions.filings?.recent;
  const start = new Date(nowMs - INDEX_DAYS * DAY_MS).toISOString().slice(0, 10);
  // A filing dated after tomorrow is a fault in the list, not a filing.
  const end = new Date(nowMs + DAY_MS).toISOString().slice(0, 10);

  /** A report SEC lists that could not be read: the list then has a hole, and its reach is not known. */
  let hole = false;

  const byAccession = new Map<string, IndexedFiling | null>();
  (recent?.form ?? []).forEach((form, i) => {
    const kind = typeof form === 'string' ? baseForm(form) : '';
    const periodic = kind === '10-K' || kind === '10-Q' || kind === '20-F';
    if (!periodic && !(kind === '8-K' && isResults(recent?.items?.[i]))) return;
    const accession = recent?.accessionNumber?.[i];
    const filed = recent?.filingDate?.[i];
    const doc = recent?.primaryDocument?.[i];
    if (typeof accession !== 'string' || !isAccession(accession) || !isDay(filed) || !isDoc(doc)) {
      if (!isDay(filed) || filed > start) hole = true;
      return;
    }
    const accepted = recent?.acceptanceDateTime?.[i];
    const acceptedAt = isTime(accepted) ? accepted : null;
    if (filed <= start) return;
    if (filed > end || (acceptedAt !== null && acceptedAt.slice(0, 10) > end)) {
      hole = true;
      return;
    }
    const reported = recent?.reportDate?.[i];
    const entry: IndexedFiling = { accession, form, filed, period: isDay(reported) && reported <= filed ? reported : null, acceptedAt, doc };
    const seen = byAccession.get(accession);
    // One accession written two ways: neither is believed.
    if (seen === undefined) byAccession.set(accession, entry);
    else if (seen === null || JSON.stringify(seen) !== JSON.stringify(entry)) {
      byAccession.set(accession, null);
      hole = true;
    }
  });

  const listed = [...byAccession.values()]
    .filter((filing): filing is IndexedFiling => filing !== null)
    .sort((a, b) => orderKey(b).localeCompare(orderKey(a)) || b.accession.localeCompare(a.accession));
  const all = listed.slice(0, MAX_FILINGS);
  const originals = all.filter((filing) => !isAmendment(filing.form) && filing.period !== null);
  /** The one original report of these kinds whose period ended `gap` days before this one's, accepted before it. */
  const oneBefore = (filing: IndexedFiling, kinds: string[], gap: readonly [number, number]): string | undefined => {
    const fits = originals.filter((other) => kinds.includes(other.form) && within(daysBetween(filing.period!, other.period!), gap));
    return fits.length === 1 && acceptedBefore(fits[0]!, filing) ? fits[0]!.accession : undefined;
  };

  for (const filing of all) {
    if (filing.period === null) continue;
    const kind = baseForm(filing.form);
    if (isAmendment(filing.form)) {
      const fits = originals.filter((other) => other.form === kind && other.period === filing.period);
      if (fits.length === 1 && acceptedBefore(fits[0]!, filing)) filing.amends = fits[0]!.accession;
      continue;
    }
    // Two original reports of one kind for one period: which is the report is not known, so it ties to nothing.
    if (originals.filter((other) => other.form === kind && other.period === filing.period).length > 1) continue;
    if (kind === '10-Q') {
      // The quarter before a first quarter is closed by the annual report.
      filing.prior = oneBefore(filing, ['10-Q', '10-K'], QUARTER_GAP);
      filing.yearEarlier = oneBefore(filing, ['10-Q'], YEAR_GAP);
    } else if (kind === '10-K' || kind === '20-F') {
      filing.prior = oneBefore(filing, [kind], YEAR_GAP);
    }
    if (filing.prior === undefined) delete filing.prior;
    if (filing.yearEarlier === undefined) delete filing.yearEarlier;
  }

  const byId = new Map(all.map((filing) => [filing.accession, filing]));
  // Oldest first, so each report lists its amendments in the order they came.
  for (const filing of [...all].reverse()) {
    if (!filing.amends) continue;
    const original = byId.get(filing.amends)!;
    (original.amendedBy ??= []).push(filing.accession);
  }

  /** The list is whole from the day after its oldest entry: a cut can fall in the middle of that day. */
  const dayAfter = (day: string) => new Date(Date.parse(day) + DAY_MS).toISOString().slice(0, 10);
  // An empty `files` is SEC saying nothing older exists. Otherwise the recent list may have been cut at its oldest day.
  const older = submissions.filings?.files;
  const oldest = (recent?.filingDate ?? []).filter(isDay).sort()[0];
  const cuts = [dayAfter(start)];
  if (!(Array.isArray(older) && older.length === 0)) cuts.push(oldest ? dayAfter(oldest) : '');
  if (listed.length > all.length) cuts.push(dayAfter(all.map((filing) => filing.filed).sort()[0]!));
  return { filings: all, reach: hole || cuts.includes('') ? null : cuts.sort().at(-1)! };
}
