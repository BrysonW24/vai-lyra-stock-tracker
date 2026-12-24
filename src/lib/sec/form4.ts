/**
 * Insider Form 4 trades for one US-listed company, read by the server straight from SEC EDGAR (row 634).
 *
 * The emerging-winners scan stores Form 4 trades only for the names it scores, so most ticker pages had
 * nothing to show. This reads the same record the worker reads (workers/emerging_winner/form4_source.py):
 * the company's filing index, then up to six Form 4 documents filed in the last 90 days, keeping only
 * open-market purchases (P) and sales (S). Free, no key, no database. Each company is read at most every
 * six hours (shared cache). SEC asks for a declared User-Agent and at most ten requests a second:
 * requests start at least 150ms apart and a refusal (403 or 429) ends the read. Nothing is guessed: a
 * document that cannot be read is left out and the read says so.
 */
import { cacheGet, cacheSet } from '@/lib/cache';
import { archiveUrl, secCikMap, secGetter, SecRefused, submissionsUrl, SPACING_MS, type Submissions } from './client';
import { companyNumber, sameCompany } from './identity';

const READ_KEY = (symbol: string) => `sec:form4:v1:${symbol}`;
const READ_KEEP_SECONDS = 6 * 3_600;
const WINDOW_DAYS = 90;
const MAX_DOCS = 6;

export interface Form4Trade {
  date: string | null;
  side: 'buy' | 'sell';
  shares: number;
  price_usd: number;
  value_usd: number;
}

export interface Form4Filing {
  filed: string;
  url: string;
  read_at: string | null;
  transactions: Form4Trade[];
}

export type Form4Read =
  | {
      status: 'available';
      readAt: string;
      filings: Form4Filing[];
      /** Form 4 filings in the 90-day window, including ones with no open-market trade. */
      filingsInWindow: number;
      /** Filings in the window that were not read (beyond the six most recent, or not answered). */
      notRead: number;
    }
  | { status: 'not-us' }
  /** SEC's records do not point to one company for the ticker, so no trades are shown. */
  | { status: 'unclear' }
  | { status: 'unavailable' };

export interface Form4Options {
  nowMs?: number;
  fetchImpl?: typeof fetch;
  spacingMs?: number;
  budgetMs?: number;
}

/** One number from a Form 4 element: `<transactionShares><value>1,200</value></transactionShares>`. */
function numberIn(block: string, tag: string): number | null {
  const inner = new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`).exec(block)?.[1];
  if (inner == null) return null;
  const raw = (/<value>([\s\S]*?)<\/value>/.exec(inner)?.[1] ?? inner).replace(/,/g, '').trim();
  if (!raw) return null;
  const value = Number(raw);
  return Number.isFinite(value) ? value : null;
}

function textIn(block: string, tag: string): string | null {
  const inner = new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`).exec(block)?.[1];
  if (inner == null) return null;
  return (/<value>([\s\S]*?)<\/value>/.exec(inner)?.[1] ?? inner).trim() || null;
}

/**
 * Pure: the open-market purchases and sales in one Form 4 document, the same rule as the worker's
 * parse_form4_xml. Grants, option exercises, tax withholding and gifts are left out; a row with no
 * share count, no price or no acquired/disposed code is left out rather than guessed.
 */
export function parseForm4Trades(xml: string): Form4Trade[] {
  const trades: Form4Trade[] = [];
  for (const match of xml.matchAll(/<nonDerivativeTransaction>([\s\S]*?)<\/nonDerivativeTransaction>/g)) {
    const block = match[1]!;
    const code = (textIn(block, 'transactionCode') ?? '').toUpperCase();
    if (code !== 'P' && code !== 'S') continue;
    const shares = numberIn(block, 'transactionShares');
    const price = numberIn(block, 'transactionPricePerShare');
    const acquired = (textIn(block, 'transactionAcquiredDisposedCode') ?? '').toUpperCase();
    if (shares == null || price == null || (acquired !== 'A' && acquired !== 'D')) continue;
    trades.push({
      date: textIn(block, 'transactionDate'),
      side: acquired === 'A' ? 'buy' : 'sell',
      shares,
      price_usd: price,
      value_usd: Math.round(shares * price * 100) / 100,
    });
  }
  return trades;
}

/** Pure: the Form 4 filings in the window, newest first. */
export function form4InWindow(submissions: Submissions, nowMs: number, windowDays = WINDOW_DAYS) {
  const recent = submissions.filings?.recent;
  const start = new Date(nowMs - windowDays * 86_400_000).toISOString().slice(0, 10);
  const out: { accession: string; filed: string; doc: string }[] = [];
  (recent?.form ?? []).forEach((form, index) => {
    const filed = recent?.filingDate?.[index];
    const accession = recent?.accessionNumber?.[index];
    const doc = recent?.primaryDocument?.[index];
    if (form !== '4' || !filed || !accession || !doc || filed <= start) return;
    out.push({ accession, filed, doc });
  });
  return out.sort((a, b) => b.filed.localeCompare(a.filed));
}

/**
 * The last good SEC read for a name, if one is kept, without asking SEC: for a line that names the trades on a
 * closed row. Null when nothing is kept, so the caller says less rather than wait on SEC EDGAR.
 */
export async function keptForm4Read(symbol: string): Promise<Form4Read | null> {
  const ticker = secTicker(symbol);
  if (!ticker) return { status: 'not-us' };
  const kept = await cacheGet<Form4Read>(READ_KEY(ticker));
  return kept && kept.status !== 'unavailable' ? kept : null;
}

/**
 * Only plain US tickers are SEC filers: BHP.AX, 7203.T or SHEL.L never are. A US share class (BRK.B,
 * BRK-B, HEI.A) is, and SEC lists it with a dash. A one-letter suffix past C is an exchange (.L London,
 * .V Venture, .F Frankfurt), never a class.
 */
export function secTicker(symbol: string): string | null {
  const upper = symbol.trim().toUpperCase();
  if (/^[A-Z]{1,5}([.-][A-C])?$/.test(upper)) return upper.replace('.', '-');
  return null;
}

export async function readForm4FromSec(symbol: string, options: Form4Options = {}): Promise<Form4Read> {
  const ticker = secTicker(symbol);
  if (!ticker) return { status: 'not-us' };
  const kept = await cacheGet<Form4Read>(READ_KEY(ticker));
  if (kept && kept.status !== 'unavailable') return kept;

  const { nowMs = Date.now(), fetchImpl = fetch, spacingMs = SPACING_MS, budgetMs = 6_000 } = options;
  const { get, budget } = secGetter({ fetchImpl, spacingMs, budgetMs });

  try {
    const ciks = await secCikMap(get);
    if (!ciks) return { status: 'unavailable' };
    const company = companyNumber(ciks, ticker);
    if (company.state === 'two') return { status: 'unclear' };
    if (company.state === 'none') return { status: 'not-us' };
    const { cik } = company;

    const index = await get(submissionsUrl(cik));
    if (!index.ok) return { status: 'unavailable' };
    const submissions = (await index.json()) as Submissions;
    // An index for another company, or one that does not list this ticker, is not this stock's. The answer is
    // kept like a good read, so SEC is not asked again on every view.
    if (!sameCompany(submissions, cik, ticker)) {
      const unclear: Form4Read = { status: 'unclear' };
      await cacheSet(READ_KEY(ticker), unclear, READ_KEEP_SECONDS);
      return unclear;
    }
    const window = form4InWindow(submissions, nowMs);

    const filings: Form4Filing[] = [];
    let read = 0;
    for (const entry of window.slice(0, MAX_DOCS)) {
      const url = archiveUrl(cik, entry.accession, entry.doc);
      try {
        const res = await get(url, 'application/xml,text/xml');
        if (!res.ok) continue;
        const transactions = parseForm4Trades(await res.text());
        read += 1;
        if (transactions.length) filings.push({ filed: entry.filed, url, read_at: new Date().toISOString(), transactions });
      } catch (error) {
        if (error instanceof SecRefused || budget.aborted) break;
      }
    }
    if (window.length && read === 0) return { status: 'unavailable' };
    const result: Form4Read = {
      status: 'available',
      readAt: new Date(nowMs).toISOString(),
      filings,
      filingsInWindow: window.length,
      notRead: window.length - read,
    };
    await cacheSet(READ_KEY(ticker), result, READ_KEEP_SECONDS);
    return result;
  } catch {
    return { status: 'unavailable' };
  }
}
