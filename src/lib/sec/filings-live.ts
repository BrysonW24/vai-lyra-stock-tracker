/**
 * Recent filings for the scanned names, read by the server from SEC EDGAR (row 524). /filings showed only
 * an example set; this lists what each company actually filed in the last 30 days - the form, the day,
 * what SEC's index says it covers - each linked to the filing itself. No summary is written for it:
 * the reader opens the original.
 *
 * Same shape as the fundamentals read (./read.ts): each company's filing index is read at most every
 * twelve hours and kept in the shared cache, one view reads what it can inside its budget, and the page
 * finishes the rest after it has answered.
 */
import { cacheGet, cacheSet } from '@/lib/cache';
import { SCANNED_NAMES } from './names';
import { archiveUrl, secCikMap, secGetter, SecRefused, submissionsUrl, SPACING_MS, type Submissions } from './client';
import { isAccession } from './filing-accession';
import { reachedIndex, type IndexedFiling } from './filing-index';
import { companyNumber, sameCompany } from './identity';

const CACHE_KEY = 'sec:filings:v1';
/** One company's indexed reports. A key of its own per company: three years of reports for every name is too much for one value. */
const INDEX_KEY = (symbol: string) => `sec:filing-index:v1:${symbol}`;
export const FRESH_MS = 12 * 3_600_000;
const KEEP_SECONDS = 7 * 86_400;
const WINDOW_DAYS = 30;
const CONCURRENCY = 4;
const MAX_ROWS = 60;

/** The forms a reader of company news cares about. 20-F and 6-K are what foreign issuers (ASML, ARM) file. */
export const FORM_WORDS: Record<string, string> = {
  '8-K': 'Current report',
  '10-Q': 'Quarterly report',
  '10-K': 'Annual report',
  '20-F': 'Annual report (foreign issuer)',
  '6-K': 'Report from a foreign issuer',
  'S-1': 'Registration statement',
  'S-3': 'Registration statement',
};

/** The 8-K items people most often need named; any other item is shown by its number. */
const ITEM_WORDS: Record<string, string> = {
  '1.01': 'material agreement',
  '1.02': 'agreement ended',
  '2.01': 'acquisition or sale completed',
  '2.02': 'results of operations',
  '2.03': 'new debt',
  '2.05': 'restructuring costs',
  '2.06': 'impairment',
  '3.01': 'listing notice',
  '5.02': 'director or officer change',
  '5.03': 'bylaw change',
  '5.07': 'shareholder vote',
  '7.01': 'Regulation FD disclosure',
  '8.01': 'other events',
};

export interface LiveFiling {
  symbol: string;
  name: string;
  form: string;
  filed: string;
  /** In words, from SEC's own index: "Current report: results of operations". */
  covers: string;
  url: string;
  readAt: string;
  /** SEC's number for the filing, the last day of the period reported on, and when SEC accepted it, as SEC's list gives them. Rows read before 24 Dec 2026 have none of the three. */
  accession?: string;
  period?: string;
  acceptedAt?: string;
}

/** One company's reports back three years, each tied to its amendments and to the period before (./filing-index.ts). */
export interface CompanyFilingIndex {
  readAt: string;
  cik: number;
  filings: IndexedFiling[];
  /** The first day from which every report is known to be listed (./filing-index.ts). Null, or missing on an index kept before it was worked out: not known. */
  reach?: string | null;
}

/** A filing as one company's read keeps it: the board adds the company's name. */
export type CompanyFiling = Omit<LiveFiling, 'name'>;

interface CompanyFilings {
  readAt: string;
  /** SEC's records do not point to one company for the ticker, so no filings are listed. */
  unclear?: true;
  filings: CompanyFiling[];
}

export interface LiveFilingsBoard {
  rows: LiveFiling[];
  /** Tickers SEC's records do not tie to one company: nothing is listed for them. Left out when there are none. */
  unclear?: string[];
  /** Every filing found in the window, before the list is cut to the newest few. Older boards lack it. */
  total?: number;
  /** Companies whose index has been read. */
  read: number;
  /** Companies not read yet in this pass: another pass reads them. */
  pending: number;
  /** True when nothing could be read at all. */
  unavailable: boolean;
  /** When the company read longest ago was read: every row is at least this fresh. Older boards lack it. */
  readAt?: string;
}

/** Pure: what a filing covers, in words. Exhibit-only 8-K items (9.01) are left out of the words. */
export function filingCovers(form: string, items: string | undefined): string {
  const base = FORM_WORDS[form] ?? form;
  if (form !== '8-K' || !items) return base;
  const named = items.split(',').map((item) => item.trim()).filter((item) => item && item !== '9.01');
  if (!named.length) return base;
  return `${base}: ${named.map((item) => ITEM_WORDS[item] ?? `item ${item}`).join(', ')}`;
}

/** The last filing day outside the window at `nowMs`: a filing counts only when it was filed after it. */
function windowStart(nowMs: number): string {
  return new Date(nowMs - WINDOW_DAYS * 86_400_000).toISOString().slice(0, 10);
}

/** Is a filing day inside the 30 days up to `nowMs`? */
export const inWindow = (filed: string, nowMs: number) => filed > windowStart(nowMs);

/** Pure: one company's filings of the kinds above in the window, newest first. */
export function recentFilings(symbol: string, cik: number, submissions: Submissions, nowMs: number, readAt: string): CompanyFilings['filings'] {
  const recent = submissions.filings?.recent;
  const start = windowStart(nowMs);
  const out: CompanyFilings['filings'] = [];
  (recent?.form ?? []).forEach((form, index) => {
    const filed = recent?.filingDate?.[index];
    const accession = recent?.accessionNumber?.[index];
    const doc = recent?.primaryDocument?.[index];
    if (!FORM_WORDS[form] || !filed || !accession || !doc || filed <= start) return;
    const period = recent?.reportDate?.[index];
    const acceptedAt = recent?.acceptanceDateTime?.[index];
    out.push({
      symbol, form, filed, covers: filingCovers(form, recent?.items?.[index]), url: archiveUrl(cik, accession, doc), readAt,
      ...(isAccession(accession) ? { accession } : {}),
      ...(period && /^\d{4}-\d\d-\d\d$/.test(period) && period <= filed ? { period } : {}),
      ...(acceptedAt && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d/.test(acceptedAt) ? { acceptedAt } : {}),
    });
  });
  return out.sort((a, b) => b.filed.localeCompare(a.filed));
}

/**
 * The report index kept for one scanned name, or null when its filing list has not been read since the
 * index began. It never asks SEC: the filings read above fills it, each company at most every twelve hours.
 */
export async function keptFilingIndex(symbol: string): Promise<CompanyFilingIndex | null> {
  const ticker = symbol.toUpperCase();
  if (!SCANNED_NAMES.some(([scanned]) => scanned === ticker)) return null;
  return (await cacheGet<CompanyFilingIndex>(INDEX_KEY(ticker))) ?? null;
}

export interface KeptFilings {
  /** Every filing of the last 30 days, newest first. */
  rows: Omit<LiveFiling, 'name'>[];
  /** Scanned companies whose list has been read, of how many. */
  read: number;
  of: number;
  /** When the company read longest ago was read. */
  readAt: string;
}

/** What is kept for the scanned names, asking SEC nothing. Null when nothing has been read: that is not "no filings". */
export async function keptRecentFilings(nowMs: number = Date.now()): Promise<KeptFilings | null> {
  const kept = await cacheGet<Record<string, CompanyFilings>>(CACHE_KEY);
  const companies = SCANNED_NAMES.flatMap(([symbol]) => { const company = kept?.[symbol]; return company && !company.unclear ? [company] : []; });
  if (!companies.length) return null;
  const start = windowStart(nowMs);
  return {
    rows: companies.flatMap((company) => company.filings).filter((filing) => filing.filed > start).sort((a, b) => b.filed.localeCompare(a.filed) || a.symbol.localeCompare(b.symbol)),
    read: companies.length,
    of: SCANNED_NAMES.length,
    readAt: companies.map((company) => company.readAt).sort()[0]!,
  };
}

/** What the read above last kept for one company, when it is under twelve hours old. It never asks SEC. */
export async function keptCompanyFilings(ticker: string, nowMs: number): Promise<{ status: 'read'; readAt: string; filings: CompanyFiling[] } | null> {
  const entry = (await cacheGet<Record<string, CompanyFilings>>(CACHE_KEY))?.[ticker];
  // A name with nothing listed may be one SEC has no number for, so an empty entry is not taken as an answer.
  if (!entry?.filings.length || nowMs - Date.parse(entry.readAt) >= FRESH_MS) return null;
  return { status: 'read', readAt: entry.readAt, filings: entry.filings };
}

export interface FilingsReadOptions {
  budgetMs?: number;
  nowMs?: number;
  fetchImpl?: typeof fetch;
  spacingMs?: number;
}

let inFlight: Promise<LiveFilingsBoard> | null = null;

export function readSecFilings(options: FilingsReadOptions = {}): Promise<LiveFilingsBoard> {
  inFlight ??= pass(options).finally(() => {
    inFlight = null;
  });
  return inFlight;
}

async function pass({ budgetMs = 6_000, nowMs = Date.now(), fetchImpl = fetch, spacingMs = SPACING_MS }: FilingsReadOptions): Promise<LiveFilingsBoard> {
  const kept = (await cacheGet<Record<string, CompanyFilings>>(CACHE_KEY)) ?? {};
  const due = SCANNED_NAMES.map(([symbol]) => symbol).filter((symbol) => !kept[symbol] || nowMs - Date.parse(kept[symbol].readAt) >= FRESH_MS);

  if (due.length) {
    const { get, budget } = secGetter({ fetchImpl, spacingMs, budgetMs });
    let ciks: Record<string, number> | null = null;
    try {
      ciks = await secCikMap(get);
    } catch {
      ciks = null;
    }
    if (ciks) {
      let refused = false;
      let next = 0;
      const worker = async () => {
        while (next < due.length && !refused && !budget.aborted) {
          const symbol = due[next++]!;
          const ticker = symbol.replace('.', '-');
          const company = companyNumber(ciks!, ticker);
          const readAt = new Date(nowMs).toISOString();
          if (company.state !== 'one') {
            kept[symbol] = { readAt, filings: [], ...(company.state === 'two' ? { unclear: true as const } : {}) };
            continue;
          }
          const { cik } = company;
          try {
            const res = await get(submissionsUrl(cik));
            if (res.ok) {
              const submissions = (await res.json()) as Submissions;
              // An index for another company, or one that does not list this ticker, lists nothing here. It is kept as
              // unclear, so SEC is asked again at the next due read, not on every view.
              const same = sameCompany(submissions, cik, ticker);
              kept[symbol] = same ? { readAt, filings: recentFilings(symbol, cik, submissions, nowMs, readAt) } : { readAt, filings: [], unclear: true };
              // The same reply fills the report index, so no company is read twice for it. Another company's list leaves an empty one.
              await cacheSet(INDEX_KEY(symbol), { readAt, cik, ...(same ? reachedIndex(submissions, nowMs) : { filings: [], reach: null }) } satisfies CompanyFilingIndex, KEEP_SECONDS);
            }
          } catch (error) {
            if (error instanceof SecRefused) refused = true;
          }
        }
      };
      await Promise.all(Array.from({ length: CONCURRENCY }, worker));
      // Another server may have saved its own reads while this pass ran. Keep the newer read of each
      // company, so a slower pass never puts back what a faster one replaced.
      const latest = (await cacheGet<Record<string, CompanyFilings>>(CACHE_KEY)) ?? {};
      for (const [symbol, entry] of Object.entries(latest)) {
        if (!kept[symbol] || Date.parse(entry.readAt) > Date.parse(kept[symbol].readAt)) kept[symbol] = entry;
      }
      await cacheSet(CACHE_KEY, kept, KEEP_SECONDS);
    }
  }

  const names = new Map(SCANNED_NAMES.map(([symbol, name]) => [symbol, name]));
  const read = SCANNED_NAMES.filter(([symbol]) => kept[symbol]).length;
  // The window is applied again as the page is read, not only when each company was last read (up to
  // twelve hours apart), so the count moves only when SEC's own list does.
  const start = windowStart(nowMs);
  const all = Object.values(kept)
    .flatMap((company) => company.filings)
    .filter((filing) => names.has(filing.symbol) && filing.filed > start)
    .map((filing) => ({ ...filing, name: names.get(filing.symbol)! }))
    .sort((a, b) => b.filed.localeCompare(a.filed) || a.symbol.localeCompare(b.symbol));
  const rows = all.slice(0, MAX_ROWS);
  // ISO times sort as they read, so the first is the oldest.
  const [readAt] = SCANNED_NAMES.flatMap(([symbol]) => (kept[symbol] ? [kept[symbol].readAt] : [])).sort();
  const unclear = SCANNED_NAMES.flatMap(([symbol]) => (kept[symbol]?.unclear ? [symbol] : []));
  return { rows, total: all.length, read, pending: SCANNED_NAMES.length - read, unavailable: read === 0, readAt, ...(unclear.length ? { unclear } : {}) };
}
