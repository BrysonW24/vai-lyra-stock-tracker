/**
 * The stock page's company facts, from what workers/company_facts stored: what it does, who runs it, where it sits
 * and twelve months of insider buying and selling. At most four small table reads, no outside request, nothing written.
 *
 * What is left out, on purpose, so the page draws nothing in its place:
 * - a fact that was looked for and was not certain, or that no source has;
 * - a fact read too long ago to stand behind (the *_DAYS limits below);
 * - a link that is not on its source's own site;
 * - the rank, when fewer than five other companies share the industry.
 * An insider is a role (officer, director, large owner), never a person. The chief executive is named only when an SEC
 * filing and Wikidata agree. "No trades in twelve months" is an answer (empty lists); "not known" is an absent field;
 * "could not be read just now" is `unread`, so a page can say which it was.
 */

/** Weekly job, so this allows four missed weeks. */
export const FACT_DAYS = 35;
/** "No trades in the last 12 months" stops being safe to say sooner than a town does. */
export const INSIDER_DAYS = 14;
/** An annual report stands until the next one is due, with four months to file it. */
export const REPORT_DAYS = 500;
/** The weekly size list, allowing two missed weeks. */
export const SIZE_DAYS = 21;
/** The same floor as the fair-value ranges: five other companies, or no comparison. */
export const MIN_PEERS = 5;

const DAY_MS = 86_400_000;
/** Stored as one letter to keep the table small. */
const ROLES = { o: 'officer', d: 'director', l: 'large owner' } as const;
export type InsiderRole = (typeof ROLES)[keyof typeof ROLES];

export interface CompanyFacts {
  does?: {
    text: string;
    /** The day the report's year ended, when SEC gives it: "Written from its annual report for the year to 31 Dec 2025". */
    yearEnded?: string;
    filed: string;
    sourceUrl: string;
    readAt: string;
  };
  runs?: {
    name: string;
    /** The filing says co-chief executive: say so, because someone else holds the title too. */
    coChief?: true;
    /** The filing that gives this person the title, and the day it was filed. */
    filed: string;
    sourceUrl: string;
    /** Wikidata's start date, only as exact as Wikidata has it: a year ("2014"), a month ("2017-07") or a day ("2014-10-08"). */
    since?: string;
    wikidataUrl: string;
    wikipediaUrl?: string;
    /** A link only. Lyra never reads LinkedIn. */
    linkedinUrl?: string;
    /** A free licence and its credit. Show the credit wherever the photo shows. */
    photo?: { file: string; licence: string; licenceUrl?: string; credit?: string; pageUrl: string };
    readAt: string;
  };
  sits?: { town: string; state?: string; country: string; sourceUrl: string; readAt: string };
  rank?: {
    /** 1 is the largest. */
    place: number;
    /** Companies Lyra scans in this industry whose size is known, this one included. */
    of: number;
    /** More in the industry whose size in US dollars is not known. Above 0, say "of the N whose size Lyra knows". */
    withoutSize: number;
    /** SEC's own words for the industry. */
    industry: string;
    sizeUsd: number;
    /** The oldest of the sizes compared. */
    sizesReadAt: string;
  };
  insiders?: {
    /** First and last month covered, "2026-01" and "2026-12". */
    from: string;
    to: string;
    /** Only months with a trade, oldest first. A month is when the trade was filed. `boughtNoPrice` and `soldNoPrice` count
     *  the filings whose price is only in a footnote: their dollars are in no total here. Absent when there are none. */
    months: { month: string; bought: number; sold: number; soldOnPlan: number; boughtNoPrice?: number; soldNoPrice?: number; byRole: { role: InsiderRole; bought: number; sold: number; soldOnPlan: number }[] }[];
    /** The newest purchase and sale for each role, newest first. `onPlan`: a sale arranged in advance.
     *  `sharesNoPrice`: shares whose price is only in a footnote, in neither `usd` nor `shares`, which are 0 when it is all of them. */
    latest: { role: InsiderRole; side: 'bought' | 'sold'; filed: string; usd: number; shares: number; sharesNoPrice?: number; onPlan: boolean; sourceUrl: string }[];
    sourceUrl: string;
    readAt: string;
  };
}

export interface CompanyFactsRead {
  facts: CompanyFacts;
  /** What could not be read just now. 'all': none of it, and `facts` is empty. 'rank': the place by size only. Absent when everything was read: a missing fact is then not known. */
  unread?: 'all' | 'rank';
}

type Row = Record<string, unknown>;
interface Query extends PromiseLike<{ data: unknown; error: unknown }> {
  select(columns: string): Query;
  eq(column: string, value: unknown): Query;
  in(column: string, values: string[]): Query;
  limit(count: number): Query;
}
export interface FactsDb {
  from(table: string): unknown;
}

const object = (value: unknown): Row | null => (value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Row) : null);
const list = (value: unknown): Row[] => (Array.isArray(value) ? value.map(object).filter((row): row is Row => row !== null) : []);
const text = (value: unknown): string | undefined => (typeof value === 'string' && value.trim() ? value.trim() : undefined);
const amount = (value: unknown): number => (typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0);
const isDay = (value: unknown): value is string => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
const isMonth = (value: unknown): value is string => typeof value === 'string' && /^\d{4}-\d{2}$/.test(value);
const roleOf = (value: unknown): InsiderRole | undefined => (value === 'o' || value === 'd' || value === 'l' ? ROLES[value] : undefined);

function within(at: unknown, days: number, now: Date): boolean {
  const then = typeof at === 'string' ? Date.parse(at) : NaN;
  return Number.isFinite(then) && now.getTime() - then <= days * DAY_MS;
}

/** The address when it is https and on this site, else nothing. */
function linkOn(value: unknown, site: string): string | undefined {
  if (typeof value !== 'string') return undefined;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.hostname === site ? url.href : undefined;
  } catch {
    return undefined;
  }
}

/** The licence's own page, from its name as Commons writes it: "CC BY-SA 3.0 de" is /licenses/by-sa/3.0/de/. */
function licencePage(licence: string): string | undefined {
  const cc = /^CC (BY(?:-SA)?) (\d\.\d)(?: ([a-z]{2}))?$/i.exec(licence);
  if (cc) return `https://creativecommons.org/licenses/${cc[1].toLowerCase()}/${cc[2]}/${cc[3] ? `${cc[3].toLowerCase()}/` : ''}`;
  return /^CC0\b/i.test(licence) ? 'https://creativecommons.org/publicdomain/zero/1.0/' : undefined;
}

/** The rows, or null when they could not be read. A table not created yet holds nothing, which is an answer. */
async function rows(query: Query): Promise<Row[] | null> {
  try {
    const { data, error } = await query;
    if (!error) return list(data);
    return ['PGRST205', '42P01'].includes(String(object(error)?.code)) ? [] : null;
  } catch {
    return null;
  }
}

function whatItDoes(row: Row | undefined, now: Date): CompanyFacts['does'] {
  const value = object(row?.value);
  const sentence = text(value?.text);
  const sourceUrl = linkOn(row?.source_url, 'www.sec.gov');
  if (!row || !sentence || !sourceUrl || !isDay(row.as_of) || !within(row.as_of, REPORT_DAYS, now)) return undefined;
  return { text: sentence, ...(isDay(value?.period) ? { yearEnded: value.period } : {}), filed: row.as_of, sourceUrl, readAt: String(row.read_at) };
}

function whoRunsIt(row: Row | undefined, now: Date): CompanyFacts['runs'] {
  const value = object(row?.value);
  const name = text(value?.name);
  const sourceUrl = linkOn(row?.source_url, 'www.sec.gov');
  const person = text(value?.wikidata);
  if (!row || !value || !name || !sourceUrl || !person || !/^Q\d+$/.test(person) || !isDay(row.as_of) || !within(row.read_at, FACT_DAYS, now)) return undefined;
  const start = text(value.since);
  const since = start && /^\d{4}(-\d{2}(-\d{2})?)?$/.test(start) ? start : undefined;
  const article = text(value.wikipedia);
  const handle = text(value.linkedin);
  const photo = object(value.photo);
  const file = text(photo?.file);
  const licence = text(photo?.licence);
  const licenceUrl = licence ? licencePage(licence) : undefined;
  const credit = text(photo?.credit);
  return {
    name, filed: row.as_of, sourceUrl, wikidataUrl: `https://www.wikidata.org/wiki/${person}`, readAt: String(row.read_at),
    ...(value.co === true ? { coChief: true as const } : {}),
    ...(since ? { since } : {}),
    ...(article && !/[/?#\s]/.test(article) ? { wikipediaUrl: `https://en.wikipedia.org/wiki/${article}` } : {}),
    ...(handle && /^[\w%-]{3,100}$/.test(handle) ? { linkedinUrl: `https://www.linkedin.com/in/${handle}/` } : {}),
    ...(file && licence ? { photo: { file, licence, pageUrl: `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(file.replaceAll(' ', '_'))}`, ...(licenceUrl ? { licenceUrl } : {}), ...(credit ? { credit } : {}) } } : {}),
  };
}

function whereItSits(row: Row | undefined, now: Date): CompanyFacts['sits'] {
  const value = object(row?.value);
  const [town, state, country] = [text(value?.town), text(value?.state), text(value?.country)];
  const sourceUrl = linkOn(row?.source_url, 'www.sec.gov');
  if (!row || !town || !country || !sourceUrl || !within(row.read_at, FACT_DAYS, now)) return undefined;
  return { town, ...(state ? { state } : {}), country, sourceUrl, readAt: String(row.read_at) };
}

function insiderStrip(row: Row | undefined, cik: unknown, now: Date): CompanyFacts['insiders'] {
  const value = object(row?.value);
  const sourceUrl = linkOn(row?.source_url, 'www.sec.gov');
  if (!row || !value || !sourceUrl || !isMonth(value.from) || !isMonth(value.to) || !within(row.read_at, INSIDER_DAYS, now)) return undefined;
  const { from, to } = value as { from: string; to: string };
  const months = Object.entries(object(value.months) ?? {})
    .filter(([month]) => isMonth(month) && month >= from && month <= to)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, roles]) => {
      const byRole = Object.entries(object(roles) ?? {}).flatMap(([letter, sums]) => {
        const role = roleOf(letter);
        return role && Array.isArray(sums) ? [{ role, bought: amount(sums[0]), sold: amount(sums[1]), soldOnPlan: amount(sums[2]) }] : [];
      });
      const total = (key: 'bought' | 'sold' | 'soldOnPlan') => byRole.reduce((sum, part) => sum + part[key], 0);
      const noPrice = (at: 3 | 4) => Object.entries(object(roles) ?? {}).reduce((sum, [letter, sums]) => sum + (roleOf(letter) && Array.isArray(sums) ? amount(sums[at]) : 0), 0);
      const [boughtNoPrice, soldNoPrice] = [noPrice(3), noPrice(4)];
      return {
        month, bought: total('bought'), sold: total('sold'), soldOnPlan: total('soldOnPlan'),
        ...(boughtNoPrice ? { boughtNoPrice } : {}), ...(soldNoPrice ? { soldNoPrice } : {}), byRole,
      };
    });
  // [role, 'b' or 's', day filed, dollars, shares, accession, 1 when sold on a plan, shares priced only in a footnote]
  const latest = (Array.isArray(value.latest) ? value.latest : []).flatMap((trade: unknown) => {
    const [letter, way, filed, usd, shares, number, plan, noted] = Array.isArray(trade) ? (trade as unknown[]) : [];
    const [role, accession] = [roleOf(letter), text(number)];
    if (!role || (way !== 'b' && way !== 's') || !isDay(filed) || (!amount(usd) && !amount(noted))) return [];
    const link = accession && /^\d{10}-\d{2}-\d{6}$/.test(accession) && Number.isInteger(cik)
      ? `https://www.sec.gov/Archives/edgar/data/${cik}/${accession.replaceAll('-', '')}/${accession}-index.htm` : sourceUrl;
    const side: 'bought' | 'sold' = way === 'b' ? 'bought' : 'sold';
    return [{ role, side, filed, usd: amount(usd), shares: amount(shares), ...(amount(noted) ? { sharesNoPrice: amount(noted) } : {}), onPlan: plan === 1, sourceUrl: link }];
  });
  return { from, to, months, latest, sourceUrl, readAt: String(row.read_at) };
}

/** Its place by size among the companies Lyra scans in the same SEC industry. Two share classes are one company. 'unread' when a read failed. */
async function rankBySize(db: FactsDb, symbol: string, own: Row | undefined, now: Date): Promise<CompanyFacts['rank'] | 'unread'> {
  const mine = object(own?.value);
  const industry = text(mine?.industry);
  if (!own || !mine || !industry || !text(mine.sic) || !Number.isInteger(mine.cik) || !within(own.read_at, FACT_DAYS, now)) return undefined;
  const group = await rows((db.from('company_facts') as Query).select('symbol,value,read_at').eq('fact', 'sits').eq('value->>sic', mine.sic).limit(1000));
  if (!group) return 'unread';
  const ciks = new Map(group.filter((row) => within(row.read_at, FACT_DAYS, now)).map((row) => [String(row.symbol), object(row.value)?.cik]));
  if (ciks.size <= MIN_PEERS) return undefined;
  const symbols = [...ciks.keys()];
  const [scanned, sizes] = await Promise.all([
    rows((db.from('stock_tickers') as Query).select('symbol').in('symbol', symbols).eq('is_active', true).eq('scan_enabled', true).limit(1000)),
    rows((db.from('reference_stocks') as Query).select('symbol,market_cap_m,currency,profiled_at').in('symbol', symbols).limit(1000)),
  ]);
  if (!scanned || !sizes) return 'unread';
  const active = new Set(scanned.map((row) => String(row.symbol)));
  if (!active.has(symbol)) return undefined;
  const known = new Map(sizes.map((row) => [String(row.symbol), row]));
  const companies = new Map<unknown, { usd: number; readAt: string } | null>();
  for (const [name, cik] of ciks) {
    if (!active.has(name) || !Number.isInteger(cik)) continue;
    const size = known.get(name);
    const millions = Number(size?.market_cap_m);
    const usable = size && size.currency === 'USD' && millions > 0 && within(size.profiled_at, SIZE_DAYS, now);
    const before = companies.get(cik) ?? null;
    companies.set(cik, usable && millions * 1e6 > (before?.usd ?? 0) ? { usd: millions * 1e6, readAt: String(size.profiled_at) } : before);
  }
  const ours = companies.get(mine.cik);
  const sized = [...companies.values()].filter((size) => size !== null);
  if (!ours || sized.length <= MIN_PEERS) return undefined;
  return {
    place: 1 + sized.filter((size) => size.usd > ours.usd).length, of: sized.length, withoutSize: companies.size - sized.length,
    industry, sizeUsd: ours.usd, sizesReadAt: sized.map((size) => size.readAt).sort((a, b) => Date.parse(a) - Date.parse(b))[0],
  };
}

/** Everything known about one company, and what could not be read just now. Never a guess and never an error. */
export async function readCompanyFacts(db: FactsDb, rawSymbol: string, { now = new Date() }: { now?: Date } = {}): Promise<CompanyFactsRead> {
  const symbol = rawSymbol.trim().toUpperCase();
  if (!symbol) return { facts: {} };
  const found = await rows(
    (db.from('company_facts') as Query).select('fact,value,source_url,as_of,read_at').eq('symbol', symbol).in('fact', ['does', 'runs', 'sits', 'insiders']).limit(4),
  );
  if (!found) return { facts: {}, unread: 'all' };
  const of = (fact: string) => found.find((row) => row.fact === fact);
  const rank = await rankBySize(db, symbol, of('sits'), now);
  const facts: CompanyFacts = {
    does: whatItDoes(of('does'), now),
    runs: whoRunsIt(of('runs'), now),
    sits: whereItSits(of('sits'), now),
    rank: rank === 'unread' ? undefined : rank,
    insiders: insiderStrip(of('insiders'), object(of('sits')?.value)?.cik, now),
  };
  return {
    facts: Object.fromEntries(Object.entries(facts).filter(([, fact]) => fact !== undefined)) as CompanyFacts,
    ...(rank === 'unread' ? { unread: 'rank' as const } : {}),
  };
}
