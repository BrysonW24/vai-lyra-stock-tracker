/**
 * The day's biggest moves in two fixed groups, each with the headline behind it: the small companies Lyra
 * follows (content/theme-companies.jsonl, small and micro) and a kept list of large US companies
 * (content/large-us-companies.json). Built for the Telegram reads.
 *
 * A headline is attached only when it was published in the last 24 hours AND names the company. `headline: null`
 * with `newsRead: true` is "no news found"; with `newsRead: false` the company's own news could not be read.
 *
 * Prices are Yahoo daily bars read now; a name whose latest session is older than the group's is left out.
 * A group is given only when at least half its names were compared: the biggest moves among a few names
 * that happened to answer are not the group's biggest moves.
 */
import largeList from '../../../content/large-us-companies.json';
import { detectInjectionAttempt } from '@/lib/ai/guardrails/injection';
import { fetchAllRows } from '@/lib/supabase/paging';
import { describeMove } from '@/lib/world/compute';
import { fetchDailyBars } from '@/lib/world/fetch';
import { companyHeadlines, type Headline } from '@/lib/world/news';
import { getSmallCapCompanies } from '@/lib/world-radar';

const MOVERS = 3;
/** The share of a group's names that must be compared before its biggest moves are given. */
const MIN_COMPARED = 0.5;
const CONCURRENCY = 8;
const QUOTE_TIMEOUT_MS = 3_000;
const DAY_MS = 86_400_000;
// One limit for a whole group: a slow source costs that group, never the read that asked for it.
const DEADLINE_MS = 15_000;

export interface Company {
  symbol: string;
  name: string;
  /** What headlines call it; the shortened registered name when not given. */
  words?: string[];
  /** The quote symbol, where it differs from the shown one. */
  quote?: string;
}

export const LARGE_COMPANIES: Company[] = largeList.companies;
/** Words for small names whose shortened form is an everyday phrase. */
const SMALL_WORDS: Record<string, string[]> = {
  QUBT: ['Quantum Computing Inc', 'QUBT'],
  UUUU: ['Energy Fuels', 'UUUU'],
  NB: ['NioCorp'],
  RGTI: ['Rigetti', 'RGTI'],
  NVTS: ['Navitas', 'NVTS'],
  EOSE: ['Eos Energy', 'EOSE'],
  PPTA: ['Perpetua', 'PPTA'],
  LEU: ['Centrus'],
};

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
  /** `read` counts the names compared: quoted for the group's latest session. `checkedOn` dates the kept large list. */
  | { status: 'ok'; session: string; movers: CapMover[]; read: number; of: number; checkedOn?: string }
  | { status: 'unavailable' };

/** Words a headline drops from a company's registered name. */
const NAME_TAIL = /[\s,]+(inc|incorporated|corp|corporation|co|company|and|&|ltd|limited|plc|holdings?|group|platforms|technologies|technology|class [a-c]|adr|the|sa|nv|ag)\.?$/i;

export function shortName(name: string): string {
  let out = name.trim();
  while (NAME_TAIL.test(out)) out = out.replace(NAME_TAIL, '');
  return out.replace(/^the\s+/i, '').replace(/\.com$/i, '');
}

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Everyday phrases that use a company's name as a word. Taken out before looking for the name.
const ORDINARY_PHRASES = [
  /\bbig apple\b|\bapple (?:juice|pie|cider|sauce|orchards?|trees?|crops?|harvest|growers?)\b/gi,
  /\bamazon (?:rainforest|rain forest|river|basin|jungle)\b/gi,
  /\bmeta[- ](?:analys[ie]s|description|tag|trend)s?\b/gi,
  /\b(?:student|work|tourist|travel|skilled|golden|business|digital nomad|h-?1b) visas?\b/gi,
  /\bvisa[- ](?:rules?|applications?|applicants?|holders?|programs?|programmes?|polic\w+|fees?|free|restrictions?|lottery|waivers?|bans?|requirements?|sponsorship|backlog|crackdown)\b/gi,
  /\b(?:price|inflation|sales|profit|earnings|revenue|growth|emissions?|rate|year-end) targets?\b|\btarget (?:price|date|rate|range|market)s?\b|\bon target\b/gi,
  /\boracle of omaha\b/gi,
];

/**
 * The headline names the company. As the news tagger does (`mentions_company`): everyday phrases are taken out,
 * then a name counts only as written or in all capitals (so "enCore" counts and "Energy fuels" does not).
 * A ticker counts written as one.
 */
export function namesCompany(headline: string, company: Company): boolean {
  const text = ORDINARY_PHRASES.reduce((out, phrase) => out.replace(phrase, ' '), headline);
  const symbol = escape(company.symbol);
  // A short symbol is also a word ("ON", "IT"), so by itself it counts only as $SYM or (SYM).
  if (new RegExp(`(\\$${symbol}(?![A-Za-z0-9])|\\((?:[A-Za-z]+:\\s*)?${symbol}\\))`).test(text)) return true;
  if (!company.words && company.symbol.length >= 4 && new RegExp(`(^|[^A-Za-z0-9$])${symbol}(?![A-Za-z0-9])`).test(text)) return true;
  return (company.words ?? [shortName(company.name)]).some((word) => {
    if (word.length < 3) return false;
    const found = text.matchAll(new RegExp(`(?<![A-Za-z0-9])${escape(word)}(?![A-Za-z0-9])`, 'gi'));
    return [...found].some((match) => match[0] === word || match[0] === word.toUpperCase());
  });
}

const clean = (item: Headline) => !detectInjectionAttempt(item.headline) && !detectInjectionAttempt(item.source);

async function inBatches<T, R>(items: readonly T[], work: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = [];
  for (let i = 0; i < items.length; i += CONCURRENCY) out.push(...(await Promise.all(items.slice(i, i + CONCURRENCY).map(work))));
  return out;
}

/* eslint-disable @typescript-eslint/no-explicit-any -- the Supabase client's builder types are not exported usefully */
type Db = { from: (table: string) => any };

/** Every stored headline of the last 24 hours, newest first; null when any page of them could not be read. */
async function storedHeadlines(db: Db, nowMs: number): Promise<Headline[] | null> {
  try {
    const { rows, complete } = await fetchAllRows<any>((from, to) =>
      db
        .from('news_items')
        .select('headline, title, source, url, published_at')
        .gte('published_at', new Date(nowMs - DAY_MS).toISOString())
        .lte('published_at', new Date(nowMs).toISOString())
        .order('published_at', { ascending: false })
        .order('id')
        .range(from, to),
    );
    if (!complete) return null;
    return rows
      .map((r) => ({ headline: String(r.headline ?? r.title ?? ''), source: String(r.source ?? ''), url: String(r.url ?? ''), at: String(r.published_at) }))
      .filter((h) => h.headline && /^https?:\/\//.test(h.url));
  } catch {
    return null;
  }
}

export interface CapMoverOptions {
  now?: number;
  bars?: typeof fetchDailyBars;
  news?: typeof companyHeadlines;
  deadlineMs?: number;
}

async function group(companies: Company[], stored: Headline[] | null, options: CapMoverOptions): Promise<CapGroup> {
  const now = options.now ?? Date.now();
  const bars = options.bars ?? fetchDailyBars;
  const news = options.news ?? companyHeadlines;
  const moves = await inBatches(companies, async (company) => {
    const series = await bars(company.quote ?? company.symbol, fetch, QUOTE_TIMEOUT_MS);
    const move = series && describeMove({ symbol: company.symbol, label: company.name, region: 'us', market: 'United States', kind: 'stock', exchange: 'US' }, series, now);
    return move && move.change1d !== null ? { ...company, dayPct: move.change1d, session: move.session, trading: move.trading } : null;
  });
  const read = moves.filter((m) => m !== null);
  const session = read.map((m) => m.session).sort().pop();
  if (!session) return { status: 'unavailable' };
  const compared = read.filter((m) => m.session === session);
  // Too few answered, or most are still on the session before: the top of what is left says nothing about the group.
  if (compared.length < companies.length * MIN_COMPARED) return { status: 'unavailable' };
  const top = [...compared]
    .sort((a, b) => Math.abs(b.dayPct) - Math.abs(a.dayPct))
    .slice(0, MOVERS);
  const movers = await inBatches(top, async (mover): Promise<CapMover> => {
    const find = (list: Headline[]) => list.find((h) => namesCompany(h.headline, mover) && clean(h)) ?? null;
    const kept = stored ? find(stored) : null;
    if (kept) return { ...mover, newsRead: true, headline: kept };
    const live = await news(mover.symbol, now);
    // The stored news covers the scanned names only, so for the rest a failed read is not a quiet day.
    return { ...mover, newsRead: live !== null, headline: live ? find(live) : null };
  });
  return { status: 'ok', session, movers, read: compared.length, of: companies.length };
}

async function within(work: Promise<CapGroup>, ms: number): Promise<CapGroup> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<CapGroup>((resolve) => {
    timer = setTimeout(() => resolve({ status: 'unavailable' }), ms);
  });
  try {
    return await Promise.race([work.catch((): CapGroup => ({ status: 'unavailable' })), late]);
  } finally {
    clearTimeout(timer);
  }
}

export async function capMovers(db: Db, options: CapMoverOptions = {}): Promise<{ small: CapGroup; large: CapGroup }> {
  const now = options.now ?? Date.now();
  const stored = storedHeadlines(db, now);
  const run = async (companies: Company[]) => group(companies, await stored, { ...options, now });
  const small = getSmallCapCompanies().map((c) => ({ symbol: c.symbol, name: c.name, words: SMALL_WORDS[c.symbol] }));
  const ms = options.deadlineMs ?? DEADLINE_MS;
  const [smallGroup, largeGroup] = await Promise.all([within(run(small), ms), within(run(LARGE_COMPANIES), ms)]);
  return { small: smallGroup, large: largeGroup.status === 'ok' ? { ...largeGroup, checkedOn: largeList.checkedOn } : largeGroup };
}
