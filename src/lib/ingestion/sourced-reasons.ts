/**
 * Sourced reasons for a list of US names, newest first: an insider's open-market purchase (insider_buys,
 * SEC Form 4) and a government contract award (gov_awards, USAspending). One call for several names, two
 * table reads in all, nothing written.
 *
 * What is left out, on purpose:
 * - a name with nothing: it is absent from the answer, never an empty placeholder;
 * - a figure that is not known: the field is absent, never a zero;
 * - a purchase made under a plan set in advance (Rule 10b5-1), which is not a fresh decision;
 * - a purchase whose filer is not an officer, a director or a large owner;
 * - an award matched to no ticker or to more than one, since the match is by company name and unsure;
 * - an award with no date, or any item whose link is not on its source's own site.
 * Lyra stores no person's name or title for an insider, so none is returned.
 */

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
      /** The day the award was signed. */
      date: string;
      amountUsd?: number;
      sourceUrl: string;
      readAt: string;
    };

type Row = Record<string, unknown>;
interface Query extends PromiseLike<{ data: unknown; error: unknown }> {
  select(columns: string): Query;
  in(column: string, values: string[]): Query;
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

export function awardReason(row: Row, wanted: ReadonlySet<string>): SourcedReason | null {
  const tickers = Array.isArray(row.tickers) ? [...new Set(row.tickers.map((t) => String(t).toUpperCase()))] : [];
  const agency = typeof row.agency === 'string' ? row.agency.trim() : '';
  const sourceUrl = linkOn(row.source_url, /(^|\.)usaspending\.gov$/);
  const readAt = readTime(row.read_at);
  if (tickers.length !== 1 || !wanted.has(tickers[0]) || !agency || !isDay(row.award_date) || !sourceUrl || !readAt) return null;
  const amountUsd = known(row.amount_usd);
  return { kind: 'gov_award', symbol: tickers[0], agency, date: row.award_date, ...(amountUsd === undefined ? {} : { amountUsd }), sourceUrl, readAt };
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
 * {symbol: reasons, newest first}. Reads at most 20 rows a name from each table (two reads in all); a table
 * that cannot be read gives no reasons of its kind and does not fail the other.
 */
export async function readSourcedReasons(db: ReasonsDb | null, symbols: readonly string[], options: ReasonOptions = {}): Promise<Record<string, SourcedReason[]>> {
  const names = usSymbols(symbols);
  if (!db || names.length === 0) return {};
  const now = options.now ?? new Date();
  const perName = Math.max(1, Math.floor(options.perName ?? DEFAULT_PER_NAME));
  const wanted = new Set(names);
  const since = (days: number) => day(new Date(now.getTime() - days * DAY_MS));
  const cap = names.length * ROWS_PER_NAME;
  const table = (name: string) => db.from(name) as Query;
  const [buys, awards] = await Promise.all([
    rows(() => table('insider_buys')
      .select('symbol, role, traded_on, filed_on, shares, value_usd, planned, source_url, read_at')
      .in('symbol', names).gte('filed_on', since(INSIDER_WINDOW_DAYS)).order('filed_on', { ascending: false }).limit(cap)),
    rows(() => table('gov_awards')
      .select('agency, tickers, amount_usd, award_date, source_url, read_at')
      .overlaps('tickers', names).gte('award_date', since(AWARD_WINDOW_DAYS)).order('award_date', { ascending: false }).limit(cap)),
  ]);
  const today = day(now);
  const found = [
    ...buys.map((row) => insiderReason(row, wanted)).filter((r) => r && r.date >= since(INSIDER_WINDOW_DAYS)),
    ...awards.map((row) => awardReason(row, wanted)),
  ].filter((r): r is SourcedReason => r !== null && r.date <= today);
  found.sort((a, b) => b.date.localeCompare(a.date) || b.readAt.localeCompare(a.readAt));
  const out: Record<string, SourcedReason[]> = {};
  for (const reason of found) {
    const list = (out[reason.symbol] ??= []);
    if (list.length < perName) list.push(reason);
  }
  return out;
}
