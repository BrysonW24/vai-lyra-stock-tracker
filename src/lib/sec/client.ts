/**
 * The one way the web server asks SEC EDGAR for something outside company facts: the declared
 * User-Agent, requests started at least 150ms apart (SEC allows ten a second), one time budget for the
 * whole read, and a refusal (403 or 429) that ends it. Used by the Form 4 read (row 634) and the
 * filings list (row 524).
 */
import { cacheGet, cacheSet } from '@/lib/cache';
import { env } from '@/lib/env';
import { tickerNumbers, type ListedTicker } from './identity';

const TICKERS_URL = 'https://www.sec.gov/files/company_tickers.json';
const DEFAULT_USER_AGENT = 'Lyra research audit (contact: research@vivacityai.com.au)';
// v2 since 24 Dec 2026: a v1 map kept the last of two companies listed for one ticker, and a kept one would go on guessing for a week.
const ALL_TICKERS_KEY = 'sec:tickers:all:v2';
const TICKERS_KEEP_SECONDS = 7 * 86_400;
const REQUEST_TIMEOUT_MS = 8_000;

export const SPACING_MS = 150;

export class SecRefused extends Error {}

export interface SecGetterOptions {
  fetchImpl?: typeof fetch;
  spacingMs?: number;
  budgetMs?: number;
}

export interface SecGetter {
  get: (url: string, accept?: string) => Promise<Response>;
  budget: AbortSignal;
}

export function secGetter({ fetchImpl = fetch, spacingMs = SPACING_MS, budgetMs = 6_000 }: SecGetterOptions = {}): SecGetter {
  const budget = AbortSignal.timeout(budgetMs);
  let nextStart = 0;
  const get = async (url: string, accept = 'application/json'): Promise<Response> => {
    const start = Math.max(Date.now(), nextStart);
    nextStart = start + spacingMs;
    if (start > Date.now()) await new Promise((resolve) => setTimeout(resolve, start - Date.now()));
    budget.throwIfAborted();
    const res = await fetchImpl(url, {
      headers: { 'User-Agent': env.SEC_USER_AGENT ?? DEFAULT_USER_AGENT, Accept: accept },
      cache: 'no-store',
      signal: AbortSignal.any([budget, AbortSignal.timeout(REQUEST_TIMEOUT_MS)]),
    });
    if (res.status === 403 || res.status === 429) throw new SecRefused(`SEC ${res.status}`);
    return res;
  };
  return { get, budget };
}

/**
 * Every SEC-listed ticker to its CIK, read once a week. Null when SEC could not be read. A ticker SEC lists for
 * two companies maps to TWO_COMPANIES: read a number out with companyNumber(), never by index.
 */
export async function secCikMap(get: SecGetter['get']): Promise<Record<string, number> | null> {
  const kept = await cacheGet<Record<string, number>>(ALL_TICKERS_KEY);
  if (kept) return kept;
  const res = await get(TICKERS_URL);
  if (!res.ok) return null;
  const map = tickerNumbers(Object.values((await res.json()) as Record<string, ListedTicker>));
  if (!Object.keys(map).length) return null;
  await cacheSet(ALL_TICKERS_KEY, map, TICKERS_KEEP_SECONDS);
  return map;
}

export const submissionsUrl = (cik: number) => `https://data.sec.gov/submissions/CIK${String(cik).padStart(10, '0')}.json`;

/** A filing's document in the EDGAR archive. A styled-view path ('xslF345X05/x.xml') is the raw file's name. */
export const archiveUrl = (cik: number, accession: string, doc: string) =>
  `https://www.sec.gov/Archives/edgar/data/${cik}/${accession.replace(/-/g, '')}/${doc.split('/').pop() ?? doc}`;

export interface Submissions {
  /** The company number, zero-padded, and the tickers SEC lists for it. */
  cik?: string | number;
  tickers?: string[];
  filings?: {
    recent?: {
      accessionNumber?: string[];
      filingDate?: string[];
      /** The last day of the period a report covers; empty for a filing with none. */
      reportDate?: string[];
      acceptanceDateTime?: string[];
      form?: string[];
      primaryDocument?: string[];
      items?: string[];
      primaryDocDescription?: string[];
    };
    /** Older filings SEC keeps in further files. Empty when `recent` is the company's whole list. */
    files?: unknown[];
  };
}
