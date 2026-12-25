/**
 * Company fundamentals for the scanned names, read by the server from SEC EDGAR - free, no key, no
 * database, so it works the same on a signed-in deployment, on Solo and on a fresh clone.
 *
 * A company-facts file is a few megabytes, so each is read at most once a day and only the few
 * figures kept (in the shared cache). One view reads what it can inside its budget; the page finishes
 * the rest after it has answered. SEC asks for a declared User-Agent and at most ten requests a
 * second: requests start at least 150ms apart, and a refusal (403 or 429) ends the pass.
 */
import { cacheGet, cacheGetOrThrow, cacheSet } from '@/lib/cache';
import { env } from '@/lib/env';
import { secCikMap } from './client';
import { companyNumber, sameCompany, secTicker, tickerNumbers, type ListedTicker } from './identity';
import { keptFilingIndex } from './filings-live';
import { SCANNED_NAMES } from './names';
import { salesYears, type SalesYear } from './history';
import { nineMonthReports, profitAShare, QUARTER_MAX_AGE_DAYS, quarterMoney, type Filing, type PerShare, type QuarterMoney } from './money';
import { profitYears, type ProfitYear } from './profit-steps';
import { newestPeriodEnd, quarterlyFigures, type Quarter } from './quarters';
import { MAX_AGE_DAYS, parseCompanyFacts, type AnnualFigures, type CompanyFacts } from './parse';

const TICKERS_URL = 'https://www.sec.gov/files/company_tickers.json';
const FACTS_URL = (cik: number) => `https://data.sec.gov/api/xbrl/companyfacts/CIK${String(cik).padStart(10, '0')}.json`;
/** The identity the workers already declare (workers/emerging_winner/edgar_source.py). */
const DEFAULT_USER_AGENT = 'Lyra research audit (contact: research@vivacityai.com.au)';

const CACHE_KEY = 'sec:fundamentals:v1';
// v2 since 24 Dec 2026: a v1 map kept the last of two companies listed for one ticker, and a kept one would go on guessing for a week.
const TICKERS_KEY = 'sec:tickers:v2';
/** A company is read again after a day; its last reading is kept a week for when SEC does not answer. */
const FRESH_MS = 24 * 3_600_000;
const KEEP_SECONDS = 7 * 86_400;
const REQUEST_TIMEOUT_MS = 10_000;
const SPACING_MS = 150;
const CONCURRENCY = 4;

/** One company's last quarters (./quarters.ts). A key of its own per company, so the board's one value stays small. */
const QUARTERS_KEY = (symbol: string) => `sec:quarters:v1:${symbol}`;

/**
 * What the shared store would not keep, held by this server instance instead, under the same key and for as long. SEC's
 * public accounts only, never anything of a reader's. Without it a page that has just read a company's quarters loses
 * them, and asks SEC for the same file again a moment later. Another instance does not see it.
 */
const held = new Map<string, { value: unknown; until: number }>();
const MOST_HELD = 200;

async function keep<T>(key: string, value: T, seconds: number): Promise<void> {
  held.delete(key);
  if ((await cacheSet(key, value, seconds)) !== false) return;
  held.set(key, { value, until: Date.now() + seconds * 1000 });
  if (held.size > MOST_HELD) held.delete(held.keys().next().value!);
}

/** What the store has or what this instance holds, whichever was read from SEC later: a store that keeps nothing new still gives its old copy. A `read` that throws when the store cannot be read throws here too, before this instance's own copy is looked at. */
async function take<T>(key: string, read: typeof cacheGet = cacheGet): Promise<T | null> {
  const stored = await read<T>(key);
  const entry = held.get(key);
  const own = entry && Date.now() < entry.until ? (entry.value as T) : null;
  if (stored === null || own === null) return stored ?? own;
  return readAtOf(own) > readAtOf(stored) ? own : stored;
}

const readAtOf = (value: unknown): string => {
  const at = typeof value === 'object' && value !== null && 'readAt' in value ? value.readAt : null;
  return typeof at === 'string' ? at : '';
};

export interface CompanyQuarters {
  readAt: string;
  cik: number;
  /** Oldest first, at most eight. Empty when SEC holds no US-dollar quarterly figures for the company. */
  quarters: Quarter[];
  /** The end of the newest period reported, for `againstYearEarlier`: later than the last quarter's when the newest one is not known. */
  newestEnd: string | null;
  /** Sales for the last years, oldest first. Missing on a reading kept from before 25 Dec 2026: not read, which is not none. */
  years?: SalesYear[];
  /** Where the last years' sales went, newest first. Missing as `years` is. */
  profit?: ProfitYear[];
  /** Profit a share against a year earlier, or null when no one filing gives both. Missing as `years` is. */
  perShare?: PerShare | null;
  /** The nine-month reports the last quarters were worked out from, by accession. Missing as `years` is. */
  nineMonths?: Record<string, Filing>;
}

/**
 * Kept from the company facts reply the annual figures already read, so no company is read twice.
 * Another company's file keeps an empty list.
 */
async function keepQuarters(symbol: string, cik: number, readAt: string, facts: CompanyFacts | null): Promise<CompanyQuarters> {
  let quarters: Quarter[] = [];
  if (facts) {
    // SEC's acceptance times, where the filing index holds them, order two filings of one day.
    const index = await keptFilingIndex(symbol);
    const accepted = Object.fromEntries((index?.filings ?? []).flatMap((filing) => (filing.acceptedAt ? [[filing.accession, filing.acceptedAt]] : [])));
    quarters = quarterlyFigures(facts, accepted);
  }
  const kept: CompanyQuarters = { readAt, cik, quarters, newestEnd: facts && newestPeriodEnd(facts), years: facts ? salesYears(facts) : [], profit: facts ? profitYears(facts) : [], perShare: facts && profitAShare(facts), nineMonths: facts ? nineMonthReports(facts, quarters) : {} };
  await keep(QUARTERS_KEY(symbol), kept, KEEP_SECONDS);
  return kept;
}

/** The quarters kept for one scanned name, or null when its company facts have not been read since they began. Never asks SEC. */
export async function keptQuarters(symbol: string): Promise<CompanyQuarters | null> {
  return quartersOf(symbol, cacheGet);
}

/** The same, but a store that cannot be read is a throw and not "none kept". */
export async function keptQuartersOrThrow(symbol: string): Promise<CompanyQuarters | null> {
  return quartersOf(symbol, cacheGetOrThrow);
}

async function quartersOf(symbol: string, read: typeof cacheGet): Promise<CompanyQuarters | null> {
  const ticker = symbol.toUpperCase();
  if (!SCANNED_NAMES.some(([scanned]) => scanned === ticker)) return null;
  return take<CompanyQuarters>(QUARTERS_KEY(ticker), read);
}

/** Asked for in the last hour, so a company SEC does not answer for is not asked about again on every view. */
const ASKED_KEY = (symbol: string) => `sec:quarters:asked:v1:${symbol}`;
const ASK_AGAIN_SECONDS = 3_600;

/** SEC refused a company's read a moment ago, so a list of holdings asks it nothing until this lapses. */
const REFUSED_KEY = 'sec:refused:v1';
const REFUSED_SECONDS = 600;

/** True when a company's kept quarters are missing or a day old. */
export const quartersAreDue = (kept: Pick<CompanyQuarters, 'readAt'> | null, nowMs = Date.now()): boolean => !kept || nowMs - Date.parse(kept.readAt) >= FRESH_MS;

/**
 * Reads one scanned company's accounts again when its quarters are due, for the results row on its own page. That page
 * only ever shows what is kept, so it calls this once it has answered. Without it the quarters are filled only when
 * someone opens Company figures or More about.
 */
export async function refreshQuarters(symbol: string, { nowMs = Date.now(), fetchImpl = fetch }: Pick<ReadOptions, 'nowMs' | 'fetchImpl'> = {}): Promise<void> {
  const ticker = symbol.toUpperCase();
  if (!SCANNED_NAMES.some(([scanned]) => scanned === ticker) || !quartersAreDue(await keptQuarters(ticker), nowMs)) return;
  if (await take<string>(ASKED_KEY(ticker))) return;
  await keep(ASKED_KEY(ticker), new Date(nowMs).toISOString(), ASK_AGAIN_SECONDS);
  // `money`: an annual reading kept from before the quarters began is read again too.
  await companyRead(ticker, { nowMs, fetchImpl, money: true });
}

export interface CompanyReading {
  /** When SEC was read (ISO). */
  readAt: string;
  /** Null when SEC has no recent US-dollar annual figures for the name. */
  figures: AnnualFigures | null;
  /** SEC's company number, for the filing list. Readings cached before 21 Dec 2026 have none. */
  cik?: number;
  /** SEC's records do not point to one company: the ticker is listed for two, or the file was another company's. */
  unclear?: true;
}

export type FundamentalsRow =
  | { symbol: string; name: string; state: 'ok'; readAt: string; figures: AnnualFigures; cik?: number }
  /** `unclear`: SEC's records do not point to one company for the ticker, so no figures are shown for it. */
  | { symbol: string; name: string; state: 'none' | 'pending' | 'failed' | 'unclear' };

export interface FundamentalsBoard {
  rows: FundamentalsRow[];
  /** Names not tried yet in this pass: another pass will read them. */
  pending: number;
}

type Readings = Record<string, CompanyReading>;

export interface ReadOptions {
  budgetMs?: number;
  nowMs?: number;
  fetchImpl?: typeof fetch;
  spacingMs?: number;
}

class Refused extends Error {}

/** The pass this server instance is running, shared by views that arrive meanwhile. */
let inFlight: Promise<FundamentalsBoard> | null = null;

export function readSecFundamentals(options: ReadOptions = {}): Promise<FundamentalsBoard> {
  inFlight ??= pass(options).finally(() => {
    inFlight = null;
  });
  return inFlight;
}

async function pass({ budgetMs = 8_000, nowMs = Date.now(), fetchImpl = fetch, spacingMs = SPACING_MS }: ReadOptions): Promise<FundamentalsBoard> {
  const kept = (await cacheGet<Readings>(CACHE_KEY)) ?? {};
  const due = SCANNED_NAMES.map(([symbol]) => symbol).filter((symbol) => !kept[symbol] || nowMs - Date.parse(kept[symbol].readAt) >= FRESH_MS);
  const failed = new Set<string>();

  if (due.length) {
    // The pass's budget is one signal, so "cut off by the budget" is read from the abort itself and
    // never from a second look at the clock.
    const budget = new AbortController();
    const timer = budgetMs > 0 ? setTimeout(() => budget.abort(), budgetMs) : undefined;
    if (!timer) budget.abort();
    let nextStart = 0;
    const get = async (url: string): Promise<Response> => {
      const start = Math.max(Date.now(), nextStart);
      nextStart = start + spacingMs;
      if (start > Date.now()) await new Promise((resolve) => setTimeout(resolve, start - Date.now()));
      budget.signal.throwIfAborted();
      const res = await fetchImpl(url, {
        headers: { 'User-Agent': env.SEC_USER_AGENT ?? DEFAULT_USER_AGENT, Accept: 'application/json' },
        cache: 'no-store',
        signal: AbortSignal.any([budget.signal, AbortSignal.timeout(REQUEST_TIMEOUT_MS)]),
      });
      if (res.status === 403 || res.status === 429) throw new Refused(`SEC ${res.status}`);
      return res;
    };

    let ciks = await cacheGet<Record<string, number>>(TICKERS_KEY);
    if (!ciks) {
      try {
        const res = await get(TICKERS_URL);
        if (res.ok) {
          const wanted = new Set(SCANNED_NAMES.map(([symbol]) => symbol));
          ciks = tickerNumbers(Object.values((await res.json()) as Record<string, ListedTicker>), wanted);
          if (Object.keys(ciks).length) await cacheSet(TICKERS_KEY, ciks, KEEP_SECONDS);
        }
      } catch {
        // No map: every due name reads as failed below.
      }
    }

    let refused = false;
    let next = 0;
    const worker = async () => {
      while (next < due.length && !refused && !budget.signal.aborted) {
        const symbol = due[next++]!;
        if (!ciks || !Object.keys(ciks).length) {
          failed.add(symbol);
          continue;
        }
        const readAt = new Date(nowMs).toISOString();
        const company = companyNumber(ciks, symbol);
        if (company.state !== 'one') {
          kept[symbol] = { readAt, figures: null, ...(company.state === 'two' ? { unclear: true as const } : {}) };
          continue;
        }
        const { cik } = company;
        try {
          const res = await get(FACTS_URL(cik));
          // 404: SEC holds no company facts for this filer.
          if (res.status === 404) kept[symbol] = { readAt, figures: null };
          else if (res.ok) {
            const facts = (await res.json()) as CompanyFacts & { cik?: unknown };
            // Another company's file is not this company's figures. It is kept as unclear, so SEC is asked again
            // after a day like any other reading, not on every view.
            const same = sameCompany(facts, cik, symbol);
            kept[symbol] = same ? { readAt, cik, figures: parseCompanyFacts(facts, nowMs) } : { readAt, figures: null, unclear: true };
            await keepQuarters(symbol, cik, readAt, same ? facts : null);
          } else failed.add(symbol);
        } catch (error) {
          if (error instanceof Refused) refused = true;
          // A request cut off by this pass's own budget did not fail: it has not been read yet.
          if (error instanceof Refused || !budget.signal.aborted) failed.add(symbol);
        }
      }
    };
    await Promise.all(Array.from({ length: CONCURRENCY }, worker));
    clearTimeout(timer);
    // A refusal fails the rest too: asking again at once would only be refused again.
    if (refused) for (const symbol of due.slice(next)) failed.add(symbol);
    await cacheSet(CACHE_KEY, kept, KEEP_SECONDS);
  }

  const numbers = await cacheGet<Record<string, number>>(TICKERS_KEY);
  const rows = SCANNED_NAMES.map(([symbol, name]): FundamentalsRow => {
    const reading = kept[symbol];
    const number = numbers ? companyNumber(numbers, symbol) : null;
    if (reading?.figures) return { symbol, name, state: 'ok', readAt: reading.readAt, figures: reading.figures, cik: reading.cik ?? (number?.state === 'one' ? number.cik : undefined) };
    if (reading) return { symbol, name, state: reading.unclear ? 'unclear' : 'none' };
    return { symbol, name, state: failed.has(symbol) ? 'failed' : 'pending' };
  });
  return { rows, pending: rows.filter((row) => row.state === 'pending').length };
}

const COMPANY_KEY = (symbol: string) => `sec:company:v1:${symbol}`;

/**
 * One US-listed company, for its own page: the board's reading when it has a fresh one, else one read of that company
 * alone, kept for a day under its own key so two pages never overwrite the board. The board lists the built-in names;
 * the scan also covers names people add, and SEC has their accounts too, so any US ticker is read here. Null for a
 * name listed elsewhere: SEC has nothing on it.
 */
export async function readSecCompany(symbol: string, options: CompanyReadOptions = {}): Promise<FundamentalsRow | null> {
  return (await companyRead(symbol, options))?.row ?? null;
}

type CompanyReadOptions = Pick<ReadOptions, 'nowMs' | 'fetchImpl'>;

/** One company's reading. With `money`, one kept from before sales by year were read is read again rather than waited out. */
async function companyRead(symbol: string, { nowMs = Date.now(), fetchImpl = fetch, money = false, heedRefusal = false }: CompanyReadOptions & { money?: boolean; /** Ask nothing for a while after SEC refused a read. */ heedRefusal?: boolean }): Promise<{ row: FundamentalsRow; kept: CompanyQuarters | null; /** SEC was not asked, or did not answer: `row` and `kept` are what was held. */ unanswered?: true; /** SEC answered 403 or 429: ask it nothing more now. */ refused?: true } | null> {
  const ticker = secTicker(symbol);
  if (!ticker) return null;
  // The row carries the symbol it was asked for (BRK.B); SEC is asked, and the reading kept, under SEC's spelling (BRK-B).
  const asked = symbol.trim().toUpperCase();
  const name = SCANNED_NAMES.find(([scanned]) => scanned === ticker)?.[1] ?? asked;
  const rowOf = ({ readAt, figures, cik, unclear }: CompanyReading): FundamentalsRow =>
    figures ? { symbol: asked, name, state: 'ok', readAt, figures, cik } : { symbol: asked, name, state: unclear ? 'unclear' : 'none' };
  const known = [await take<CompanyReading>(COMPANY_KEY(ticker)), (await cacheGet<Readings>(CACHE_KEY))?.[ticker]]
    .filter((reading): reading is CompanyReading => Boolean(reading))
    .sort((a, b) => b.readAt.localeCompare(a.readAt))[0];
  const kept = money ? await take<CompanyQuarters>(QUARTERS_KEY(ticker)) : null;
  if (known && nowMs - Date.parse(known.readAt) < FRESH_MS) {
    // SEC has no accounts for it, or not for one company: quarters kept from before that answer are not its own.
    if (!known.figures && !known.cik) return { row: rowOf(known), kept: null };
    // The quarters can be older than the yearly reading, which the board reads too, so they are looked at on their own.
    if (!money || (kept && !quartersAreDue(kept, nowMs) && (!known.figures || (kept.years && kept.profit)))) return { row: rowOf(known), kept };
  }
  // The last reading, under its own date, beats none.
  const last = (): FundamentalsRow => (known ? rowOf(known) : { symbol: asked, name, state: 'failed' });
  if (heedRefusal && (await take<string>(REFUSED_KEY))) return { row: last(), kept, unanswered: true };

  const get = async (url: string) => {
    const res = await fetchImpl(url, {
      headers: { 'User-Agent': env.SEC_USER_AGENT ?? DEFAULT_USER_AGENT, Accept: 'application/json' },
      cache: 'no-store',
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (res.status === 403 || res.status === 429) throw new Refused(`SEC ${res.status}`);
    return res;
  };
  try {
    // Every US ticker's company number, shared with the insider and filing reads.
    const ciks = await secCikMap(get);
    if (!ciks) throw new Error('SEC ticker list not read');
    const company = companyNumber(ciks, ticker);
    const readAt = new Date(nowMs).toISOString();
    let reading: CompanyReading = { readAt, figures: null, ...(company.state === 'two' ? { unclear: true as const } : {}) };
    let now: CompanyQuarters | null = null;
    if (company.state === 'one') {
      const { cik } = company;
      const res = await get(FACTS_URL(cik));
      if (!res.ok && res.status !== 404) throw new Error(`SEC ${res.status}`);
      if (res.ok) {
        const facts = (await res.json()) as CompanyFacts & { cik?: unknown };
        const same = sameCompany(facts, cik, ticker);
        reading = same ? { readAt, cik, figures: parseCompanyFacts(facts, nowMs) } : { readAt, figures: null, unclear: true };
        now = await keepQuarters(ticker, cik, readAt, same ? facts : null);
      }
    }
    await keep(COMPANY_KEY(ticker), reading, KEEP_SECONDS);
    return { row: rowOf(reading), kept: now };
  } catch (error) {
    const refused = error instanceof Refused;
    if (refused) await keep(REFUSED_KEY, new Date(nowMs).toISOString(), REFUSED_SECONDS);
    return { row: last(), kept, unanswered: true, ...(refused ? { refused } : {}) };
  }
}

/**
 * What is kept for these names, asking SEC nothing: a list of holdings is read on every view of Portfolio, and one
 * company's file is a few megabytes. Undefined for a name not read yet; null for one the SEC does not cover.
 */
export async function keptCompanies(symbols: ReadonlyArray<string>): Promise<Record<string, CompanyReading | null | undefined>> {
  const board = (await cacheGet<Readings>(CACHE_KEY)) ?? {};
  const entries = await Promise.all(
    symbols.map(async (symbol) => {
      const ticker = secTicker(symbol);
      if (!ticker) return [symbol, null] as const;
      const newest = [await take<CompanyReading>(COMPANY_KEY(ticker)), board[ticker]]
        .filter((reading): reading is CompanyReading => Boolean(reading))
        .sort((a, b) => b.readAt.localeCompare(a.readAt))[0];
      return [symbol, newest] as const;
    }),
  );
  return Object.fromEntries(entries);
}

/** Companies one view of a list may read, one after another. The next view reads the next few. */
const LIST_READS = 4;

/** Reads the first few of these names that are not kept, or are a day old. For after a page has answered. A refusal ends it. */
export async function refreshCompanies(symbols: ReadonlyArray<string>, { nowMs = Date.now(), fetchImpl = fetch }: CompanyReadOptions = {}): Promise<void> {
  const kept = await keptCompanies(symbols);
  let read = 0;
  for (const symbol of symbols) {
    if (read >= LIST_READS || (await take<string>(REFUSED_KEY))) return;
    const reading = kept[symbol];
    const ticker = secTicker(symbol);
    if (!ticker || reading === null || (reading && nowMs - Date.parse(reading.readAt) < FRESH_MS)) continue;
    // Asked for in the last hour and still not kept: SEC did not answer, so it is not asked again yet.
    if (await take<string>(ASKED_KEY(ticker))) continue;
    await keep(ASKED_KEY(ticker), new Date(nowMs).toISOString(), ASK_AGAIN_SECONDS);
    read += 1;
    // Told here as well as kept, so the pass ends whatever became of the note.
    if ((await companyRead(ticker, { nowMs, fetchImpl }))?.refused) return;
  }
}

export type CompanyMoney =
  | {
      state: 'ok';
      symbol: string;
      cik: number | null;
      /** When SEC was read (ISO). */
      readAt: string;
      /** The latest yearly accounts, for the health checks. */
      figures: AnnualFigures;
      /** Null when neither this company's quarters nor its years could be read this time: not read, which is not none. */
      money: { quarter: QuarterMoney | null; perShare: PerShare | null; years: SalesYear[]; profit?: ProfitYear[] } | null;
    }
  /** `elsewhere`: not listed in the US, so the SEC has no accounts for it and is not asked. */
  | { state: 'none' | 'unclear' | 'failed' | 'elsewhere'; symbol: string };

/**
 * One company's quarters, for a page that is ready to wait for them: SEC is asked when none are kept or they are a day old.
 * `answered` is false when SEC did not answer, or refused a read a moment ago and is left alone: the quarters are then
 * the last ones kept, under their own day, or null.
 */
export async function readQuarters(symbol: string, options: CompanyReadOptions = {}): Promise<{ quarters: CompanyQuarters | null; answered: boolean }> {
  const read = await companyRead(symbol, { ...options, money: true, heedRefusal: true });
  return { quarters: read?.kept ?? null, answered: !read?.unanswered };
}

/** How one company makes money: its newest quarter against a year earlier, profit a share, sales by year, and its yearly accounts. Nothing goes in the database. */
export async function readCompanyMoney(symbol: string, options: CompanyReadOptions = {}): Promise<CompanyMoney> {
  const read = await companyRead(symbol, { ...options, money: true });
  if (!read) return { state: 'elsewhere', symbol };
  const { row, kept } = read;
  if (row.state !== 'ok') return { state: row.state === 'pending' ? 'failed' : row.state, symbol: row.symbol };
  const nowMs = options.nowMs ?? Date.now();
  return {
    state: 'ok', symbol: row.symbol, cik: row.cik ?? kept?.cik ?? null, readAt: row.readAt, figures: row.figures,
    money: kept?.years
      ? { quarter: quarterMoney(kept.quarters, kept.newestEnd, nowMs, kept.nineMonths), perShare: recent(kept.perShare ?? null, nowMs), years: kept.years, ...(kept.profit ? { profit: kept.profit } : {}) }
      : null,
  };
}

/** A quarter's profit a share grows old as the quarter does; a full year's is due again a year later, as the yearly accounts are. */
function recent(perShare: PerShare | null, nowMs: number): PerShare | null {
  if (!perShare) return null;
  const age = (nowMs - Date.parse(perShare.periodEnd)) / 86_400_000;
  return age <= (perShare.span === 'quarter' ? QUARTER_MAX_AGE_DAYS : MAX_AGE_DAYS) ? perShare : null;
}
