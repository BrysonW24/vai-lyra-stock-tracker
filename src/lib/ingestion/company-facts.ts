/**
 * The stock page's company facts, from what workers/company_facts stored: what it does, who runs it, where it sits
 * and twelve months of insider buying and selling. One small table read, no outside request, nothing written.
 *
 * What is left out, on purpose, so the page draws nothing in its place:
 * - a fact that was looked for and was not certain, or that no source has;
 * - a fact read too long ago to stand behind (the *_DAYS limits below);
 * - a link that is not on its source's own site.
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
    /** The day the annual report was filed. Absent when the sentence is Wikipedia's own, for a company that files none in the US. */
    filed?: string;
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
    readAt: string;
  };
  sits?: { town: string; state?: string; country: string; sourceUrl: string; readAt: string };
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
  /** Set when none of it could be read just now, and `facts` is empty. Absent when it was read: a missing fact is then not known. */
  unread?: 'all';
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
  if (!row || !sentence) return undefined;
  const article = linkOn(row.source_url, 'en.wikipedia.org');
  if (article) return within(row.read_at, FACT_DAYS, now) ? { text: sentence, sourceUrl: article, readAt: String(row.read_at) } : undefined;
  const sourceUrl = linkOn(row.source_url, 'www.sec.gov');
  if (!sourceUrl || !isDay(row.as_of) || !within(row.as_of, REPORT_DAYS, now)) return undefined;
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
  return {
    name, filed: row.as_of, sourceUrl, wikidataUrl: `https://www.wikidata.org/wiki/${person}`, readAt: String(row.read_at),
    ...(value.co === true ? { coChief: true as const } : {}),
    ...(since ? { since } : {}),
    ...(article && !/[/?#\s]/.test(article) ? { wikipediaUrl: `https://en.wikipedia.org/wiki/${article}` } : {}),
    ...(handle && /^[\w%-]{3,100}$/.test(handle) ? { linkedinUrl: `https://www.linkedin.com/in/${handle}/` } : {}),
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

/** Everything known about one company, and what could not be read just now. Never a guess and never an error. */
export async function readCompanyFacts(db: FactsDb, rawSymbol: string, { now = new Date() }: { now?: Date } = {}): Promise<CompanyFactsRead> {
  const symbol = rawSymbol.trim().toUpperCase();
  if (!symbol) return { facts: {} };
  const found = await rows(
    (db.from('company_facts') as Query).select('fact,value,source_url,as_of,read_at').eq('symbol', symbol).in('fact', ['does', 'runs', 'sits', 'insiders']).limit(4),
  );
  if (!found) return { facts: {}, unread: 'all' };
  const of = (fact: string) => found.find((row) => row.fact === fact);
  const facts: CompanyFacts = {
    does: whatItDoes(of('does'), now),
    runs: whoRunsIt(of('runs'), now),
    sits: whereItSits(of('sits'), now),
    insiders: insiderStrip(of('insiders'), object(of('sits')?.value)?.cik, now),
  };
  return {
    facts: Object.fromEntries(Object.entries(facts).filter(([, fact]) => fact !== undefined)) as CompanyFacts,
  };
}
