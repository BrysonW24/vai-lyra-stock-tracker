/**
 * The one read of the stored market charts (tables indicator_days and indicator_summaries, migration 120), written
 * each weekday by workers/indicators. Both hold market facts only, and anyone may read them. A read that fails says
 * so: it is never an empty wall and never nought.
 */
import { env } from '@/lib/env';
import { keptRead } from '@/lib/reads/kept-read';
import { CHARTS } from './registry';

export type Trend = 'up' | 'flat' | 'down';

export interface PastRecord {
  n: number;
  right: number;
  rate: number | null;
  usual: number;
  verdict: string;
}

export interface StoredChange {
  event: string;
  dir: 'up' | 'down';
  record: PastRecord | null;
}

export interface DayRow {
  chart_id: string;
  as_of: string;
  close: number;
  unit: string;
  trend_d: Trend | null;
  trend_w: Trend | null;
  trend_m: Trend | null;
  vs50: 'above' | 'below' | null;
  vs200: 'above' | 'below' | null;
  gap50: number | null;
  gap200: number | null;
  from_high: number | null;
  chg20: number | null;
  divergence: { with: string; corr: number; z: number; pair_z: number; diverging: boolean } | null;
  changed_today: StoredChange[];
  stale: string | null;
  held_as_roll: boolean;
  written_at: string;
}

export interface SummaryRow {
  as_of: string;
  charts: number;
  current: number;
  compiled_at: string;
  summary: {
    enough_for_a_read?: boolean;
    not_current?: { chart: string; why?: string }[];
    /** Sources that could not be read, with how many charts each costs. Absent from a summary stored before it was kept. */
    sources_down?: { source: string; charts: number }[];
    exchanges_closed?: { exchange: string; status: string; last_session: string }[];
  };
}

/** One run of the job: its summary, and every chart's newest stored day as that run left it. */
export interface Run {
  summary: SummaryRow;
  rows: Map<string, DayRow>;
}

export type WorldRead =
  /** No database is set up here (Solo). */
  | { status: 'none' }
  | { status: 'failed' }
  /** The job has not stored a day yet. */
  | { status: 'empty' }
  /** `latest` is the newest run. `full` is the newest with enough charts for a fair picture: often the same one. */
  | { status: 'ok'; latest: Run; full: Run | null; /** The newest did not load: this is the last good read. */ old?: true };

const PAGE = 1000;
const MAX_PAGES = 12;
/** For each of the two tries. */
const TIMEOUT_MS = 4_000;
/** The tables change once a day, so one server instance asks at most this often. */
const MEMO_MS = 10 * 60_000;
/** Calendar days before the older run that the first question covers: every market's last session, a long holiday included. */
const WINDOW_DAYS = 6;
/** Rows of one run are stored in the moments before its summary. */
const RUN_MS = 60 * 60_000;
const COLUMNS = 'chart_id,as_of,close,unit,trend_d,trend_w,trend_m,vs50,vs200,gap50,gap200,from_high,chg20,divergence,changed_today,stale,held_as_roll,written_at';

type Answer = Extract<WorldRead, { status: 'ok' | 'empty' }>;
const kept = keptRead<Answer>({ freshMs: MEMO_MS, keep: ({ status }) => status === 'ok' });

export function resetWorldTodayForTests(): void {
  kept.forget();
}

export const isFull = (summary: SummaryRow) => summary.summary.enough_for_a_read !== false;

/** Whether a day was stored by this run: a shut exchange keeps an older day, whose changes are not today's. */
export const storedBy = (row: DayRow, summary: SummaryRow) => Date.parse(row.written_at) >= Date.parse(summary.compiled_at) - RUN_MS;

/** Each chart's newest day among those stored before the next run began. */
function runOf(summary: SummaryRow, next: SummaryRow | undefined, rows: DayRow[]): Run {
  const before = next ? Date.parse(next.compiled_at) - RUN_MS : Infinity;
  const newest = new Map<string, DayRow>();
  for (const row of rows) {
    if (Date.parse(row.written_at) >= before) continue;
    const kept = newest.get(row.chart_id);
    if (!kept || row.as_of > kept.as_of) newest.set(row.chart_id, row);
  }
  return { summary, rows: newest };
}

export async function readWorldToday(
  nowMs: number = Date.now(),
  fetchImpl: typeof fetch = fetch,
  url: string | undefined = env.NEXT_PUBLIC_SUPABASE_URL,
  key: string | undefined = env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  ids: string[] = CHARTS.map(({ id }) => id),
): Promise<WorldRead> {
  if (!url || !key) return { status: 'none' };
  const read = await kept.ask(() => readRuns(fetchImpl, url, key, ids), { now: nowMs });
  if (read.status === 'failed') return { status: 'failed' };
  return read.status === 'old' && read.value.status === 'ok' ? { ...read.value, old: true } : read.value;
}

/** One try. Throws when any part is not answered: half a wall is not a wall. */
async function readRuns(fetchImpl: typeof fetch, url: string, key: string, ids: string[]): Promise<Answer> {
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  const ask = async <T>(query: string): Promise<T[]> => {
    const res = await fetchImpl(`${url}/rest/v1/${query}`, { headers: { apikey: key, Authorization: `Bearer ${key}` }, cache: 'no-store', signal });
    const rows: unknown = res.ok ? await res.json() : null;
    if (!Array.isArray(rows)) throw new Error('the market charts could not be read');
    return rows as T[];
  };
  const summaries = await ask<SummaryRow>('indicator_summaries?select=as_of,summary,charts,current,compiled_at&order=as_of.desc&limit=10');
  const latest = summaries[0];
  if (!latest) return { status: 'empty' };
  const fullAt = summaries.findIndex(isFull);
  const since = new Date(Date.parse(`${(summaries[fullAt] ?? latest).as_of}T00:00:00Z`) - WINDOW_DAYS * 86_400_000).toISOString().slice(0, 10);
  const rows: DayRow[] = [];
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const part = await ask<DayRow>(`indicator_days?select=${COLUMNS}&as_of=gte.${since}&order=chart_id,as_of.desc&limit=${PAGE}&offset=${page * PAGE}`);
    rows.push(...part);
    if (part.length < PAGE) break;
  }
  // A chart whose source has gone quiet still has its last figure, further back.
  const seen = new Set(rows.map((row) => row.chart_id));
  const quiet = ids.filter((id) => !seen.has(id));
  if (quiet.length) rows.push(...(await ask<DayRow>(`indicator_days?select=${COLUMNS}&chart_id=in.(${quiet.join(',')})&order=as_of.desc&limit=${PAGE}`)));
  const run = (at: number) => runOf(summaries[at]!, summaries[at - 1], rows);
  return { status: 'ok', latest: run(0), full: fullAt < 0 ? null : run(fullAt) };
}
