/**
 * The one read of the stored connections (table indicator_connections, migration 141), written each weekday by
 * workers/indicators. Market facts only, and anyone may read them. A read that fails says so: it is never an
 * empty map and never "no link".
 */
import { env } from '@/lib/env';

export type LinkWord = 'linked' | 'not_steady' | 'no_link' | 'too_few';
export type View = 'day' | 'week' | 'month';

export interface Strength {
  strength: number;
  low: number;
  high: number;
  stretches: number;
}

export interface LinkFacts {
  a: string;
  b: string;
  /** Charts the run could not read: the pair then has no views. */
  missing?: string[];
  since?: string | null;
  through?: string | null;
  views?: Partial<Record<View, { history: Strength | null; year: Strength | null; verdict: LinkWord }>> & { '18_months'?: { stretches: number } };
  apart?: { now: boolean; a: number | null; b: number | null } | null;
}

export type StepWord = 'more' | 'less' | 'no_better' | 'too_few';

export interface StepCount {
  right: number;
  n: number;
  /** How often any stretch of that length went that way, in whole percent. */
  usual: number | null;
  sessions: number;
  verdict: StepWord;
  missing?: boolean;
}

export interface RouteFacts {
  name: string;
  chart: string;
  move: number;
  sessions: number;
  cases: number;
  /** Null only when the route's own chart was not read, and then `cases` is 0 and means nothing. */
  since: string | null;
  steps: { chart: string; way: 'up' | 'down'; ahead: Record<View, StepCount> }[];
  slow: { chart: string; way: 'up' | 'down'; ahead: StepCount }[];
  after_18_months: { chart: string; cases: { from: string; end: number; high: number; low: number }[]; /** One of its two charts was not read. */ missing?: true };
}

export interface Stored<T> {
  id: string;
  as_of: string;
  facts: T;
}

export type Read<T> =
  /** No database is set up here (Solo). */
  | { status: 'none' }
  | { status: 'failed' }
  /** The job has not stored any yet. */
  | { status: 'empty' }
  /** `day`: the run every row came from. */
  | { status: 'ok'; day: string; rows: Stored<T>[] };

const TIMEOUT_MS = 4_000;
/** The table changes once a day, so one server instance asks at most this often. */
const MEMO_MS = 10 * 60_000;
/** More than the list will ever hold; a page of the database's own limit. */
const LIMIT = 1000;

const memo = new Map<string, { at: number; read: Read<never> }>();

export function resetConnectionsForTests(): void {
  memo.clear();
}

async function read<T>(kind: 'link' | 'route', ids: string[], nowMs: number, fetchImpl: typeof fetch, url: string | undefined, key: string | undefined): Promise<Read<T>> {
  if (!url || !key) return { status: 'none' };
  const kept = memo.get(kind);
  if (kept && nowMs >= kept.at && nowMs - kept.at < MEMO_MS) return kept.read;
  try {
    const res = await fetchImpl(`${url}/rest/v1/indicator_connections?select=id,as_of,facts&kind=eq.${kind}&limit=${LIMIT}`, {
      headers: { apikey: key, Authorization: `Bearer ${key}` },
      cache: 'no-store',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const found: unknown = res.ok ? await res.json() : null;
    if (!Array.isArray(found)) return { status: 'failed' };
    // A pair taken off the list keeps its last row, and a run that died half way leaves older ones: neither is today's.
    const listed = (found as Stored<T>[]).filter(({ id }) => ids.includes(id));
    const day = listed.reduce((newest, { as_of }) => (as_of > newest ? as_of : newest), '');
    const order = new Map(ids.map((id, at) => [id, at]));
    const rows = listed.filter(({ as_of }) => as_of === day).sort((a, b) => order.get(a.id)! - order.get(b.id)!);
    const answer: Read<T> = rows.length ? { status: 'ok', day, rows } : { status: 'empty' };
    memo.set(kind, { at: nowMs, read: answer as Read<never> });
    return answer;
  } catch {
    return { status: 'failed' };
  }
}

type Rest = [nowMs?: number, fetchImpl?: typeof fetch, url?: string, key?: string];

export const readLinks = (ids: string[], ...[nowMs = Date.now(), fetchImpl = fetch, url = env.NEXT_PUBLIC_SUPABASE_URL, key = env.NEXT_PUBLIC_SUPABASE_ANON_KEY]: Rest) =>
  read<LinkFacts>('link', ids, nowMs, fetchImpl, url, key);

export const readRoutes = (ids: string[], ...[nowMs = Date.now(), fetchImpl = fetch, url = env.NEXT_PUBLIC_SUPABASE_URL, key = env.NEXT_PUBLIC_SUPABASE_ANON_KEY]: Rest) =>
  read<RouteFacts>('route', ids, nowMs, fetchImpl, url, key);

/** Calendar days without a new run before a page says so: more than a long weekend. */
const QUIET_DAYS = 5;
export const isQuiet = (day: string, today: string) => Date.parse(today) - Date.parse(day) >= QUIET_DAYS * 86_400_000;
