/**
 * What one company filed with the SEC in the last 30 days, asked when a reader opens that company's page and for no
 * other company. It makes the request More about makes for insider trades (./form4.ts): the company's filing list,
 * through the one SEC client, with its pace, time budget and contact line. The forms are those /filings lists.
 *
 * An answer is held in the shared cache for twelve hours, as /filings holds its own, and /filings' answer is used when
 * it has one, so no company is asked about twice. Nothing goes in the database. A read that fails says so: it is never
 * an empty list, and SEC is left alone for ten minutes after it.
 */
import { cacheGet, cacheSet } from '@/lib/cache';
import { secCikMap, secGetter, SPACING_MS, submissionsUrl, type Submissions } from './client';
import { FRESH_MS, inWindow, keptCompanyFilings, recentFilings, type CompanyFiling } from './filings-live';
import { companyNumber, sameCompany, secTicker } from './identity';

const KEY = (ticker: string) => `sec:company-filings:v1:${ticker}`;
const FAILED_KEY = (ticker: string) => `sec:company-filings-failed:v1:${ticker}`;
const RETRY_SECONDS = 600;

export type CompanyFilingsRead =
  | { status: 'read'; readAt: string; filings: CompanyFiling[] }
  /** SEC lists no company under the ticker. */
  | { status: 'not-listed' }
  /** SEC's records do not point to one company for the ticker, so nothing is shown. */
  | { status: 'unclear' }
  | { status: 'unavailable' };

export interface CompanyFilingsOptions {
  nowMs?: number;
  fetchImpl?: typeof fetch;
  spacingMs?: number;
  budgetMs?: number;
}

const reading = new Map<string, Promise<CompanyFilingsRead>>();

export function readCompanyFilings(symbol: string, options: CompanyFilingsOptions = {}): Promise<CompanyFilingsRead> {
  const ticker = secTicker(symbol);
  if (!ticker) return Promise.resolve({ status: 'not-listed' });
  // Two readers opening one company at once share one request.
  const going = reading.get(ticker);
  if (going) return going;
  const read = ask(ticker, options)
    .catch((): CompanyFilingsRead => ({ status: 'unavailable' }))
    .finally(() => reading.delete(ticker));
  reading.set(ticker, read);
  return read;
}

async function ask(ticker: string, { nowMs = Date.now(), fetchImpl = fetch, spacingMs = SPACING_MS, budgetMs = 6_000 }: CompanyFilingsOptions): Promise<CompanyFilingsRead> {
  const held = (await keptCompanyFilings(ticker, nowMs)) ?? (await cacheGet<CompanyFilingsRead>(KEY(ticker)));
  // A held list can be half a day old, so the 30 days are counted again from now.
  if (held) return held.status === 'read' ? { ...held, filings: held.filings.filter((filing) => inWindow(filing.filed, nowMs)) } : held;
  if (await cacheGet<boolean>(FAILED_KEY(ticker))) return { status: 'unavailable' };

  const answer = await fromSec(ticker, nowMs, secGetter({ fetchImpl, spacingMs, budgetMs }).get).catch((): CompanyFilingsRead => ({ status: 'unavailable' }));
  if (answer.status === 'unavailable') await cacheSet(FAILED_KEY(ticker), true, RETRY_SECONDS);
  else await cacheSet(KEY(ticker), answer, FRESH_MS / 1000);
  return answer;
}

async function fromSec(ticker: string, nowMs: number, get: ReturnType<typeof secGetter>['get']): Promise<CompanyFilingsRead> {
  const ciks = await secCikMap(get);
  if (!ciks) return { status: 'unavailable' };
  const company = companyNumber(ciks, ticker);
  if (company.state === 'none') return { status: 'not-listed' };
  if (company.state === 'two') return { status: 'unclear' };
  const res = await get(submissionsUrl(company.cik));
  if (!res.ok) return { status: 'unavailable' };
  const submissions = (await res.json()) as Submissions;
  if (!sameCompany(submissions, company.cik, ticker)) return { status: 'unclear' };
  // An answer with no list in it is a failed read, not a company that filed nothing.
  if (!Array.isArray(submissions.filings?.recent?.form)) return { status: 'unavailable' };
  const readAt = new Date(nowMs).toISOString();
  return { status: 'read', readAt, filings: recentFilings(ticker, company.cik, submissions, nowMs, readAt) };
}
