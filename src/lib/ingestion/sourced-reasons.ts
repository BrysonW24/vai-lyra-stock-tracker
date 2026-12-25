/**
 * Sourced reasons for a list of US names, newest first: an insider's open-market purchase (insider_buys,
 * SEC Form 4) and a government contract award (gov_awards, USAspending). One call for several names, two
 * table reads in all, nothing written. A busy name cannot push a quiet one out: see `readTable`.
 *
 * What is left out, on purpose:
 * - a name with nothing: it is absent from the answer, never an empty placeholder;
 * - a figure that is not known: the field is absent, never a zero;
 * - a purchase made under a plan set in advance (Rule 10b5-1), which is not a fresh decision;
 * - a purchase whose filer is not an officer, a director or a large owner;
 * - an award matched to no ticker or to more than one, since the match is by company name and unsure;
 * - an award with no date, or any item whose link is not on its source's own site;
 * - the second copy of a contract that both award readers stored (the copy with its signing date is kept);
 * - what an award was for, when the record does not say.
 * Lyra stores no person's name or title for an insider, so none is returned.
 */

import { NEW_CONTRACT_KIND, SMALL_CONTRACT_KIND, plainWords } from '@/lib/ingestion/new-contracts';

/** A purchase is filed within two business days and is "new" for about a month. */
export const INSIDER_WINDOW_DAYS = 30;
/** Awards are published late (defence about 90 days after signing), so a 30-day window would hide them. */
export const AWARD_WINDOW_DAYS = 120;
export const MAX_NAMES = 25;
const DEFAULT_PER_NAME = 3;
const ROWS_PER_NAME = 20;
const DAY_MS = 86_400_000;
const INSIDER_ROLES = ['officer', 'director', 'large owner'] as const;

export type InsiderRole = (typeof INSIDER_ROLES)[number];

export type SourcedReason =
  | {
      kind: 'insider_buy';
      symbol: string;
      role: InsiderRole;
      /** The trade date when the filing gave one, else the day it was filed. */
      date: string;
      dateIs: 'traded' | 'filed';
      valueUsd?: number;
      shares?: number;
      sourceUrl: string;
      readAt: string;
    }
  | {
      kind: 'gov_award';
      symbol: string;
      agency: string;
      /** The day the award was signed, or the day its work starts when `dateIs` says so. */
      date: string;
      /** Present only on awards read for the small names, whose source gives a start date and no signing date. */
      dateIs?: 'started';
      /** What was bought, in the record's own words, 140 characters at most. */
      purpose?: string;
      /** The money committed so far, not a ceiling. */
      amountUsd?: number;
      sourceUrl: string;
      readAt: string;
    };

type Row = Record<string, unknown>;
interface Query extends PromiseLike<{ data: unknown; error: unknown }> {
  select(columns: string): Query;
  in(column: string, values: readonly string[]): Query;
  eq(column: string, value: boolean): Query;
  overlaps(column: string, values: string[]): Query;
  gte(column: string, value: string): Query;
  order(column: string, options: { ascending: boolean }): Query;
  limit(count: number): Query;
}
export interface ReasonsDb {
  from(table: string): unknown;
}

export interface ReasonOptions {
  now?: Date;
  /** Most reasons returned for one name. */
  perName?: number;
  /** Count `perName` for each kind apart, so a run of insider purchases never hides an older contract. */
  eachKind?: boolean;
}

const isDay = (value: unknown): value is string => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
const day = (at: Date) => at.toISOString().slice(0, 10);
const known = (value: unknown): number | undefined => {
  const n = typeof value === 'number' ? value : typeof value === 'string' && value.trim() ? Number(value) : NaN;
  return Number.isFinite(n) && n > 0 ? n : undefined;
};
const linkOn = (value: unknown, host: RegExp): string | null => {
  if (typeof value !== 'string') return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && host.test(url.hostname) ? value : null;
  } catch {
    return null;
  }
};
const readTime = (value: unknown): string | null => (typeof value === 'string' && !Number.isNaN(Date.parse(value)) ? value : null);

/** US tickers as the tables write them, upper-cased, once each. A name with an exchange suffix (".AX") is not US. */
export function usSymbols(symbols: readonly string[]): string[] {
  const clean = symbols.map((s) => s.trim().toUpperCase()).filter((s) => /^[A-Z][A-Z0-9-]{0,9}$/.test(s));
  return [...new Set(clean)].slice(0, MAX_NAMES);
}

export function insiderReason(row: Row, wanted: ReadonlySet<string>): SourcedReason | null {
  const symbol = typeof row.symbol === 'string' ? row.symbol.toUpperCase() : '';
  const role = INSIDER_ROLES.find((r) => r === row.role);
  const sourceUrl = linkOn(row.source_url, /^www\.sec\.gov$/);
  const readAt = readTime(row.read_at);
  const traded = isDay(row.traded_on);
  const date = traded ? (row.traded_on as string) : isDay(row.filed_on) ? row.filed_on : null;
  if (!wanted.has(symbol) || !role || row.planned === true || !sourceUrl || !readAt || !date) return null;
  const valueUsd = known(row.value_usd);
  const shares = known(row.shares);
  return {
    kind: 'insider_buy', symbol, role, date, dateIs: traded ? 'traded' : 'filed',
    ...(valueUsd === undefined ? {} : { valueUsd }), ...(shares === undefined ? {} : { shares }), sourceUrl, readAt,
  };
}

/** What `plainWords` writes when a record says nothing about what was bought. */
const NO_PURPOSE = plainWords('', undefined);

/**
 * How many records open, before they say what was bought: "The purpose of this blanket purchase agreement (BPA)
 * order/call is to support...". Taken off, so the row leads with what was bought.
 */
const LEAD_IN = /^(?:the\s+)?purpose of (?:this|the)\s[^.;:]{1,120}?\sis\s+(?:to|for)\s+(?=\S)/i;

/** The record's own words, none of them cut. Absent when it has none, including the sentence `normaliseAward` writes in their place. */
function awardPurpose(row: Row, agency: string): string | undefined {
  const summary = typeof row.summary === 'string' ? row.summary.trim() : '';
  const recipient = typeof row.recipient === 'string' ? row.recipient.trim() : '';
  if (summary === `${agency} contract award to ${recipient}.`) return undefined;
  const text = plainWords(summary.replace(LEAD_IN, ''), undefined);
  return text === NO_PURPOSE ? undefined : text.charAt(0).toUpperCase() + text.slice(1);
}

/** A contract a small company won can also be one of the week's largest: its row is then left out for that one, if that one names the company. */
export function withoutSmallCopies(found: Row[]): Row[] {
  const largest = new Set(found.filter((row) => row.kind === NEW_CONTRACT_KIND && Array.isArray(row.tickers) && row.tickers.length > 0).map((row) => row.source_url));
  return found.filter((row) => row.kind !== SMALL_CONTRACT_KIND || !largest.has(row.source_url));
}

/** One contract can be stored by both award readers, under two ids and one record link. */
export function withoutCopies(reasons: SourcedReason[]): SourcedReason[] {
  const isRecord = (r: SourcedReason) => r.kind === 'gov_award' && new URL(r.sourceUrl).pathname.startsWith('/award/');
  const signed = new Set(reasons.filter((r) => isRecord(r) && r.kind === 'gov_award' && !r.dateIs).map((r) => `${r.symbol} ${r.sourceUrl}`));
  return reasons.filter((r) => !(isRecord(r) && r.kind === 'gov_award' && r.dateIs && signed.has(`${r.symbol} ${r.sourceUrl}`)));
}

export function awardReason(row: Row, wanted: ReadonlySet<string>): SourcedReason | null {
  const tickers = Array.isArray(row.tickers) ? [...new Set(row.tickers.map((t) => String(t).toUpperCase()))] : [];
  const agency = typeof row.agency === 'string' ? row.agency.trim() : '';
  const sourceUrl = linkOn(row.source_url, /(^|\.)usaspending\.gov$/);
  const readAt = readTime(row.read_at);
  if (tickers.length !== 1 || !wanted.has(tickers[0]) || !agency || !isDay(row.award_date) || !sourceUrl || !readAt) return null;
  const amountUsd = known(row.amount_usd);
  const purpose = awardPurpose(row, agency);
  return {
    kind: 'gov_award', symbol: tickers[0], agency, date: row.award_date, ...(row.kind === NEW_CONTRACT_KIND || row.kind === SMALL_CONTRACT_KIND ? {} : { dateIs: 'started' as const }),
    ...(purpose === undefined ? {} : { purpose }), ...(amountUsd === undefined ? {} : { amountUsd }), sourceUrl, readAt,
  };
}

async function rows(query: () => Query): Promise<Row[]> {
  try {
    const { data, error } = await query();
    return error || !Array.isArray(data) ? [] : (data as Row[]);
  } catch {
    return [];
  }
}

/**
 * One table's reasons for the names. The first read covers them all and is capped at 20 rows a name in total, so
 * when it comes back full, a busy name may have used a quiet one's share. Only then is each name that is still
 * short read again on its own, 20 rows at most. A read that is not full has everything, and costs nothing more.
 */
async function readTable(
  names: readonly string[],
  perName: number,
  query: (names: readonly string[], limit: number) => Query,
  toReason: (row: Row) => SourcedReason | null,
): Promise<SourcedReason[]> {
  const reasons = (found: Row[]) => withoutSmallCopies(found).map(toReason).filter((r): r is SourcedReason => r !== null);
  const cap = names.length * ROWS_PER_NAME;
  const first = await rows(() => query(names, cap));
  const found = reasons(first);
  if (names.length === 1 || first.length < cap) return found;
  const perSymbol = names.map((name) => found.filter((r) => r.symbol === name));
  const settled = await Promise.all(perSymbol.map(async (own, index) => {
    if (own.length >= perName) return own;
    const again = reasons(await rows(() => query([names[index]], ROWS_PER_NAME)));
    return again.length > own.length ? again : own;
  }));
  return settled.flat();
}

/**
 * {symbol: reasons, newest first}. Two reads in all (more only when one comes back full, see `readTable`); a
 * table that cannot be read gives no reasons of its kind and does not fail the other.
 */
export async function readSourcedReasons(db: ReasonsDb | null, symbols: readonly string[], options: ReasonOptions = {}): Promise<Record<string, SourcedReason[]>> {
  const names = usSymbols(symbols);
  if (!db || names.length === 0) return {};
  const now = options.now ?? new Date();
  const perName = Math.max(1, Math.floor(options.perName ?? DEFAULT_PER_NAME));
  const wanted = new Set(names);
  const since = (days: number) => day(new Date(now.getTime() - days * DAY_MS));
  const [insiderFrom, awardFrom, today] = [since(INSIDER_WINDOW_DAYS), since(AWARD_WINDOW_DAYS), day(now)];
  const between = (reason: SourcedReason | null, from: string) => (reason && reason.date >= from && reason.date <= today ? reason : null);
  const table = (name: string) => db.from(name) as Query;
  const found = withoutCopies((await Promise.all([
    readTable(names, perName, (asked, limit) => table('insider_buys')
      .select('symbol, role, traded_on, filed_on, shares, value_usd, planned, source_url, read_at')
      .in('symbol', asked).in('role', INSIDER_ROLES).eq('planned', false)
      .gte('filed_on', insiderFrom).order('filed_on', { ascending: false }).limit(limit),
    (row) => between(insiderReason(row, wanted), insiderFrom)),
    readTable(names, perName, (asked, limit) => table('gov_awards')
      .select('kind, agency, recipient, tickers, amount_usd, award_date, summary, source_url, read_at')
      .overlaps('tickers', [...asked])
      .gte('award_date', awardFrom).order('award_date', { ascending: false }).limit(limit),
    (row) => between(awardReason(row, wanted), awardFrom)),
  ])).flat());
  found.sort((a, b) => b.date.localeCompare(a.date) || b.readAt.localeCompare(a.readAt));
  const out: Record<string, SourcedReason[]> = {};
  for (const reason of found) {
    const list = (out[reason.symbol] ??= []);
    const counted = options.eachKind ? list.filter((kept) => kept.kind === reason.kind) : list;
    if (counted.length < perName) list.push(reason);
  }
  return out;
}
