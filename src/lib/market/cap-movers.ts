/**
 * The day's biggest moves in two fixed groups, each with the headline behind it: the small companies Lyra
 * follows (content/theme-companies.jsonl, small and micro) and the largest US companies by market value
 * (the weekly reference list). Built for the Telegram reads.
 *
 * A headline is attached only when it was published in the last 24 hours AND names the company. No such
 * headline is `headline: null` ("no news found"); a news source that could not be read is
 * `headline: undefined` with `newsRead: false`, so the two are never told apart by guesswork.
 *
 * Prices are Yahoo daily bars read now; a name whose latest session is older than the group's is left out.
 */
import { detectInjectionAttempt } from '@/lib/ai/guardrails/injection';
import { describeMove } from '@/lib/world/compute';
import { fetchDailyBars } from '@/lib/world/fetch';
import { companyHeadlines, type Headline } from '@/lib/world/news';
import { getSmallCapCompanies } from '@/lib/world-radar';

/** How many of the largest US companies are compared. */
export const LARGE_CAP_COUNT = 40;
const MOVERS = 3;
const CONCURRENCY = 8;
const QUOTE_TIMEOUT_MS = 3_000;
const DAY_MS = 86_400_000;

export interface Company {
  symbol: string;
  name: string;
}

export interface CapMover extends Company {
  dayPct: number;
  /** The trading day of the figure, YYYY-MM-DD. */
  session: string;
  /** The session is still open, so the figure is still moving. */
  trading: boolean;
  /** False when neither news source could be read for this name. */
  newsRead: boolean;
  headline: Headline | null;
}

export type CapGroup =
  | { status: 'ok'; session: string; movers: CapMover[]; read: number; of: number }
  | { status: 'unavailable' };

/** Words a headline drops from a company's registered name. */
const NAME_TAIL = /[\s,]+(inc|incorporated|corp|corporation|co|company|and|&|ltd|limited|plc|holdings?|group|platforms|technologies|technology|class [a-c]|adr|the|sa|nv|ag)\.?$/i;

export function shortName(name: string): string {
  let out = name.trim();
  while (NAME_TAIL.test(out)) out = out.replace(NAME_TAIL, '');
  return out.replace(/^the\s+/i, '').replace(/\.com$/i, '');
}

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The headline names the company: its short name as words, or its ticker written as a ticker. */
export function namesCompany(headline: string, company: Company): boolean {
  const name = shortName(company.name);
  if (name.length >= 3 && new RegExp(`(^|[^A-Za-z0-9])${escape(name)}(?![A-Za-z0-9])`, 'i').test(headline)) return true;
  const symbol = escape(company.symbol);
  // A short symbol is also a word ("ON", "IT"), so it counts only as $SYM or (SYM).
  if (new RegExp(`(\\$${symbol}(?![A-Za-z0-9])|\\((?:[A-Za-z]+:\\s*)?${symbol}\\))`).test(headline)) return true;
  return company.symbol.length >= 4 && new RegExp(`(^|[^A-Za-z0-9$])${symbol}(?![A-Za-z0-9])`).test(headline);
}

const clean = (item: Headline) => !detectInjectionAttempt(item.headline) && !detectInjectionAttempt(item.source);

async function inBatches<T, R>(items: readonly T[], work: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = [];
  for (let i = 0; i < items.length; i += CONCURRENCY) out.push(...(await Promise.all(items.slice(i, i + CONCURRENCY).map(work))));
  return out;
}

/* eslint-disable @typescript-eslint/no-explicit-any -- the Supabase client's builder types are not exported usefully */
type Db = { from: (table: string) => any };

/** Stored headlines of the last 24 hours, newest first; null when the read failed. */
async function storedHeadlines(db: Db, nowMs: number): Promise<Headline[] | null> {
  try {
    const { data, error } = await db
      .from('news_items')
      .select('headline, title, source, url, published_at')
      .gte('published_at', new Date(nowMs - DAY_MS).toISOString())
      .lte('published_at', new Date(nowMs).toISOString())
      .order('published_at', { ascending: false })
      .limit(1000);
    if (error || !data) return null;
    return (data as any[])
      .map((r) => ({ headline: String(r.headline ?? r.title ?? ''), source: String(r.source ?? ''), url: String(r.url ?? ''), at: String(r.published_at) }))
      .filter((h) => h.headline && /^https?:\/\//.test(h.url));
  } catch {
    return null;
  }
}

/** The largest US companies on the reference list, one share class each. Null when it could not be read. */
export async function largestUsCompanies(db: Db, count = LARGE_CAP_COUNT): Promise<Company[] | null> {
  try {
    const { data, error } = await db
      .from('reference_stocks')
      .select('symbol, name, market_cap_m')
      .eq('country', 'US')
      .eq('currency', 'USD')
      .not('market_cap_m', 'is', null)
      .order('market_cap_m', { ascending: false })
      .limit(count * 2);
    if (error || !data) return null;
    const seen = new Set<string>();
    const out: Company[] = [];
    for (const row of data as any[]) {
      const key = shortName(String(row.name)).toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ symbol: String(row.symbol), name: String(row.name) });
      if (out.length === count) break;
    }
    return out.length ? out : null;
  } catch {
    return null;
  }
}

export interface CapMoverOptions {
  now?: number;
  bars?: typeof fetchDailyBars;
  news?: typeof companyHeadlines;
}

async function group(companies: Company[] | null, stored: Headline[] | null, options: CapMoverOptions): Promise<CapGroup> {
  if (!companies?.length) return { status: 'unavailable' };
  const now = options.now ?? Date.now();
  const bars = options.bars ?? fetchDailyBars;
  const news = options.news ?? companyHeadlines;
  const moves = await inBatches(companies, async (company) => {
    const series = await bars(company.symbol, fetch, QUOTE_TIMEOUT_MS);
    const move = series && describeMove({ symbol: company.symbol, label: company.name, region: 'us', market: 'United States', kind: 'stock', exchange: 'US' }, series, now);
    return move && move.change1d !== null ? { ...company, dayPct: move.change1d, session: move.session, trading: move.trading } : null;
  });
  const read = moves.filter((m) => m !== null);
  const session = read.map((m) => m.session).sort().pop();
  if (!session) return { status: 'unavailable' };
  const top = read
    .filter((m) => m.session === session)
    .sort((a, b) => Math.abs(b.dayPct) - Math.abs(a.dayPct))
    .slice(0, MOVERS);
  const movers = await inBatches(top, async (mover): Promise<CapMover> => {
    const find = (list: Headline[]) => list.find((h) => namesCompany(h.headline, mover) && clean(h)) ?? null;
    const kept = stored ? find(stored) : null;
    if (kept) return { ...mover, newsRead: true, headline: kept };
    const live = await news(mover.symbol, now);
    return { ...mover, newsRead: stored !== null || live !== null, headline: live ? find(live) : null };
  });
  return { status: 'ok', session, movers, read: read.length, of: companies.length };
}

export async function capMovers(db: Db, options: CapMoverOptions = {}): Promise<{ small: CapGroup; large: CapGroup }> {
  const now = options.now ?? Date.now();
  const [stored, large] = await Promise.all([storedHeadlines(db, now), largestUsCompanies(db)]);
  const small = getSmallCapCompanies().map((c) => ({ symbol: c.symbol, name: c.name }));
  return { small: await group(small, stored, { ...options, now }), large: await group(large, stored, { ...options, now }) };
}
