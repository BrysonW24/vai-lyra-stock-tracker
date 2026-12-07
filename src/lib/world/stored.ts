/**
 * The recorded sessions (table world_sessions, written by workers/world_sessions): each market's
 * completed daily closes. The board takes these first and asks the live source only for what has
 * moved on since - a market that is open, a close not recorded yet, or one that trades round the clock.
 *
 * Never a requirement: no database, no table yet, a slow or refused read - all give an empty map and
 * the board is read live, exactly as before.
 */
import { env } from '@/lib/env';
import type { DailyBars } from './compute';
import contract from '../../../contracts/world/instruments.json';
import type { WorldInstrument } from './instruments';

export interface StoredSeries {
  bars: DailyBars;
  /** The newest recorded trading day, YYYY-MM-DD in the market's own time zone. */
  latest: string;
  /** When that day was read from the source (ISO). */
  readAt: string;
}

interface Row {
  symbol: string;
  session_date: string;
  close: number | string;
  read_at: string;
}

interface Market {
  timezone: string;
  open: string;
  close: string;
}

const MARKETS = contract.markets as Record<string, Market>;
/** Enough calendar days for the sixty sessions the three-month high looks at. */
const WINDOW_DAYS = 100;
/** PostgREST returns at most this many rows however many are asked for. */
const PAGE = 1000;
const MAX_PAGES = 12;
const TIMEOUT_MS = 3_000;
/** The table changes four times a day, so one server instance asks at most this often. */
const MEMO_MS = 15 * 60_000;

let memo: { at: number; series: Map<string, StoredSeries> } | null = null;

export function resetStoredSessionsForTests(): void {
  memo = null;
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
    const newest = list[list.length - 1]!;
    series.set(symbol, {
      // Midday UTC and a UTC zone: the bar's day reads back as the recorded session date.
      bars: { closes: list.map((r) => Number(r.close)), times: list.map((r) => Date.parse(`${r.session_date}T12:00:00Z`) / 1000), timezone: 'UTC', period: null },
      latest: newest.session_date,
      readAt: newest.read_at,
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
  const since = new Date(nowMs - WINDOW_DAYS * 86_400_000).toISOString().slice(0, 10);
  const rows: Row[] = [];
  try {
    const signal = AbortSignal.timeout(TIMEOUT_MS);
    for (let page = 0; page < MAX_PAGES; page++) {
      const query = `select=symbol,session_date,close,read_at&session_date=gte.${since}&order=symbol,session_date&limit=${PAGE}&offset=${page * PAGE}`;
      const res = await fetchImpl(`${url}/rest/v1/world_sessions?${query}`, { headers: { apikey: key, Authorization: `Bearer ${key}` }, cache: 'no-store', signal });
      if (!res.ok) return new Map();
      const batch = (await res.json()) as Row[];
      rows.push(...batch);
      if (batch.length < PAGE) break;
    }
  } catch {
    return new Map();
  }
  const series = toSeries(rows);
  memo = { at: nowMs, series };
  return series;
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
