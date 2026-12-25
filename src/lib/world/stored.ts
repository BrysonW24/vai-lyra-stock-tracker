/**
 * The recorded sessions (table world_sessions, written by workers/world_sessions): each market's
 * completed daily closes. The board takes these first and asks the live source only for what has
 * moved on since - a market that is open, a close not recorded yet, or one that trades round the clock.
 *
 * Never a requirement: no database, no table yet, a slow or refused read - all give an empty map and
 * the board is read live, exactly as before.
 */
import { env } from '@/lib/env';
import { keptRead, type KeptAnswer } from '@/lib/reads/kept-read';
import type { DailyBars } from './compute';
import contract from '../../../contracts/world/instruments.json';
import type { WorldInstrument } from './instruments';

export interface StoredSeries {
  bars: DailyBars;
  /** The newest recorded trading day, YYYY-MM-DD in the market's own time zone. */
  latest: string;
}

interface Row {
  symbol: string;
  session_date: string;
  close: number | string;
}

interface Market {
  timezone: string;
  open: string;
  close: string;
}

const MARKETS = contract.markets as Record<string, Market>;
/** Enough calendar days for the sixty sessions the three-month high looks at. */
const WINDOW_DAYS = 90;
/** PostgREST returns at most this many rows however many are asked for. */
const PAGE = 1000;
/** Room for ~243 instruments x ~64 sessions (about 16 pages), with half as much again to grow. */
const MAX_PAGES = 24;
/** Pages asked for together, so a dozen of them fit inside the timeout. */
const PARALLEL = 6;
const TIMEOUT_MS = 3_000;
/** The table changes four times a day, so one server instance asks at most this often. */
const MEMO_MS = 15 * 60_000;

let memo: { at: number; series: Map<string, StoredSeries> } | null = null;

/** Thirty calendar days: the eleven sessions a theme's two weeks need, long holidays included, in a third of the pages. */
const THEME_WINDOW_DAYS = 30;
const themeSessions = keptRead<Map<string, StoredSeries>>({ freshMs: MEMO_MS });

export function resetStoredSessionsForTests(): void {
  memo = null;
  themeSessions.forget();
}

export function toSeries(rows: readonly Row[]): Map<string, StoredSeries> {
  const bySymbol = new Map<string, Row[]>();
  for (const row of rows) {
    const list = bySymbol.get(row.symbol);
    if (list) list.push(row);
    else bySymbol.set(row.symbol, [row]);
  }
  const series = new Map<string, StoredSeries>();
  for (const [symbol, list] of bySymbol) {
    list.sort((a, b) => a.session_date.localeCompare(b.session_date));
    if (list.length < 2) continue;
    series.set(symbol, {
      // Midday UTC and a UTC zone: the bar's day reads back as the recorded session date.
      bars: { closes: list.map((r) => Number(r.close)), times: list.map((r) => Date.parse(`${r.session_date}T12:00:00Z`) / 1000), timezone: 'UTC', period: null },
      latest: list[list.length - 1]!.session_date,
    });
  }
  return series;
}

export async function readStoredSessions(
  nowMs: number = Date.now(),
  fetchImpl: typeof fetch = fetch,
  url: string | undefined = env.NEXT_PUBLIC_SUPABASE_URL,
  key: string | undefined = env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
): Promise<Map<string, StoredSeries>> {
  if (!url || !key) return new Map();
  if (memo && nowMs - memo.at >= 0 && nowMs - memo.at < MEMO_MS) return memo.series;
  try {
    const series = toSeries(await readRows(nowMs, WINDOW_DAYS, fetchImpl, url, key));
    memo = { at: nowMs, series };
    return series;
  } catch {
    return new Map();
  }
}

/**
 * The recorded closes the themes are worked from: fewer days, a second try, and the last good answer when neither is
 * answered (lib/reads/kept-read.ts). Home's two cards ask at the same moment and share the one read. A table with no
 * rows is not an answer here: the job writes it every market day.
 */
export async function readThemeSessions(
  nowMs: number = Date.now(),
  fetchImpl: typeof fetch = fetch,
  url: string | undefined = env.NEXT_PUBLIC_SUPABASE_URL,
  key: string | undefined = env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
): Promise<KeptAnswer<Map<string, StoredSeries>>> {
  if (!url || !key) return { status: 'failed' };
  return themeSessions.ask(async () => {
    const series = toSeries(await readRows(nowMs, THEME_WINDOW_DAYS, fetchImpl, url, key));
    if (!series.size) throw new Error('world_sessions is empty');
    return series;
  }, { now: nowMs });
}

/** Every recorded close of the last `windowDays`, a page at a time inside one time limit. Throws when any page is not answered. */
async function readRows(nowMs: number, windowDays: number, fetchImpl: typeof fetch, url: string, key: string): Promise<Row[]> {
  const since = new Date(nowMs - windowDays * 86_400_000).toISOString().slice(0, 10);
  const rows: Row[] = [];
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  const page = async (index: number): Promise<Row[]> => {
    const query = `select=symbol,session_date,close&session_date=gte.${since}&order=symbol,session_date&limit=${PAGE}&offset=${index * PAGE}`;
    const res = await fetchImpl(`${url}/rest/v1/world_sessions?${query}`, { headers: { apikey: key, Authorization: `Bearer ${key}` }, cache: 'no-store', signal });
    if (!res.ok) throw new Error('world_sessions not readable');
    return (await res.json()) as Row[];
  };
  // The first page alone: a missing table or a short one costs a single request.
  const first = await page(0);
  rows.push(...first);
  for (let from = 1, more = first.length === PAGE; more && from < MAX_PAGES; from += PARALLEL) {
    const batch = await Promise.all(Array.from({ length: PARALLEL }, (_, i) => page(from + i)));
    for (const part of batch) rows.push(...part);
    more = batch.every((part) => part.length === PAGE);
  }
  return rows;
}

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];

/**
 * True when the recorded series is the newest there can be: the market is shut and the recorded day
 * is its last finished weekday. A holiday looks like a missing day, so it is read live. A market
 * with no closing bell is never current.
 */
export function isCurrent(instrument: WorldInstrument, latest: string, nowMs: number): boolean {
  const market = instrument.exchange ? MARKETS[instrument.exchange] : undefined;
  if (!market) return false;
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', { timeZone: market.timezone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', weekday: 'short' })
      .formatToParts(new Date(nowMs))
      .map((part) => [part.type, part.value]),
  );
  const minutes = (clock: string) => Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3, 5));
  const now = Number(parts.hour) * 60 + Number(parts.minute);
  const weekday = WEEKDAYS.includes(parts.weekday!);
  const settled = minutes(market.close) + contract.settle_minutes;
  if (weekday && now >= minutes(market.open) && now < settled) return false;

  const day = new Date(`${parts.year}-${parts.month}-${parts.day}T12:00:00Z`);
  if (!(weekday && now >= settled)) {
    do day.setUTCDate(day.getUTCDate() - 1);
    while (day.getUTCDay() === 0 || day.getUTCDay() === 6);
  }
  return latest === day.toISOString().slice(0, 10);
}

/** What a read of recorded closes found: none configured (Solo has no database), a failed read, or the series. */
export type RecordedCloses = { status: 'unconfigured' } | { status: 'failed' } | { status: 'ok'; series: Map<string, StoredSeries> };

/** Two weeks of calendar days: at least two recorded sessions for every market, holidays included. */
const RECORDED_WINDOW_DAYS = 14;

/** One kept read per question asked (the symbols and how far back): the card's fortnight and the tiles' 30 sessions do not push each other out. */
const recordedMemo = new Map<string, { at: number; series: Map<string, StoredSeries> }>();

export function resetRecordedClosesForTests(): void {
  recordedMemo.clear();
}

/** How many reads are being kept, for tests. */
export function recordedClosesKeptForTests(): number {
  return recordedMemo.size;
}

/**
 * The last fortnight of recorded closes for a few symbols (Home's World markets card asks for each
 * region's indices), in one small read. Unlike readStoredSessions it says when the read failed, so
 * the card can say "could not be read" rather than "nothing recorded". Read-only: it never asks the
 * live source and never writes. A good read is kept for fifteen minutes per server instance.
 */
export async function readRecordedCloses(
  symbols: readonly string[],
  nowMs: number = Date.now(),
  fetchImpl: typeof fetch = fetch,
  url: string | undefined = env.NEXT_PUBLIC_SUPABASE_URL,
  key: string | undefined = env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  /** How many calendar days back to read. The card needs two sessions; a 30-session line asks for more. */
  windowDays: number = RECORDED_WINDOW_DAYS,
): Promise<RecordedCloses> {
  if (!url || !key) return { status: 'unconfigured' };
  const memoKey = `${windowDays}:${symbols.join(',')}`;
  const kept = recordedMemo.get(memoKey);
  if (kept && nowMs - kept.at >= 0 && nowMs - kept.at < MEMO_MS) return { status: 'ok', series: kept.series };
  const since = new Date(nowMs - windowDays * 86_400_000).toISOString().slice(0, 10);
  const list = encodeURIComponent(`(${symbols.map((symbol) => `"${symbol}"`).join(',')})`);
  const query = `select=symbol,session_date,close&symbol=in.${list}&session_date=gte.${since}&order=symbol,session_date&limit=${PAGE}`;
  try {
    const res = await fetchImpl(`${url}/rest/v1/world_sessions?${query}`, {
      headers: { apikey: key, Authorization: `Bearer ${key}` },
      cache: 'no-store',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) return { status: 'failed' };
    const rows = (await res.json()) as unknown;
    if (!Array.isArray(rows)) return { status: 'failed' };
    const series = toSeries(rows as Row[]);
    // A read too old to be handed back is dropped, so the kept reads never outgrow the questions asked lately.
    for (const [question, read] of recordedMemo) if (nowMs - read.at >= MEMO_MS || nowMs - read.at < 0) recordedMemo.delete(question);
    recordedMemo.set(memoKey, { at: nowMs, series });
    return { status: 'ok', series };
  } catch {
    return { status: 'failed' };
  }
}
