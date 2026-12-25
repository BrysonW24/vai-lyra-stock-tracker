/**
 * Reads of the stored Market mood (`summary.mood` in indicator_summaries, migration 120: market facts anyone may read).
 * A read that fails says so. A summary stored before the mood was worked out is passed over, never read as a nought.
 */
import { z } from 'zod';
import { env } from '@/lib/env';
import { indexSeries } from '@/lib/market/index-series';
import type { IndexSeries } from '@/lib/portfolio-frame';
import { moodSchema, type Mood } from './mood';

export type MoodRead =
  /** No database is set up here (Solo). */
  | { status: 'none' }
  | { status: 'failed' }
  /** No mood has been stored yet. */
  | { status: 'empty' }
  /** `before` is the newest earlier day with a reading: what is left to show on a day without one. */
  | { status: 'ok'; latest: Mood; before: Mood | null };

/** Each US close with a stored mood, oldest first, and the S&P 500's close on the same days. */
export interface MoodPast {
  days: string[];
  readings: Array<number | null>;
  /** Null when the index could not be read: the mood's own line then stands alone. */
  index: Array<number | null> | null;
}

const TIMEOUT_MS = 4_000;
/** The table changes once a day, so one server instance asks at most this often. */
const MEMO_MS = 10 * 60_000;
/** Rows asked for the newest reading: a week of days without one still finds the last. */
const NEWEST = 8;
/** A year of weekdays, and a few to spare. */
const YEAR_ROWS = 270;
const YEAR_MS = 366 * 86_400_000;

let memo: { at: number; read: MoodRead } | null = null;
let pastMemo: { at: number; past: MoodPast | null } | null = null;

export function resetMarketMoodForTests(): void {
  memo = null;
  pastMemo = null;
}

const fresh = (at: number, nowMs: number) => nowMs >= at && nowMs - at < MEMO_MS;

async function ask(query: string, url: string, key: string, fetchImpl: typeof fetch): Promise<unknown[]> {
  const res = await fetchImpl(`${url}/rest/v1/indicator_summaries?${query}`, { headers: { apikey: key, Authorization: `Bearer ${key}` }, cache: 'no-store', signal: AbortSignal.timeout(TIMEOUT_MS) });
  const rows: unknown = res.ok ? await res.json() : null;
  if (!Array.isArray(rows)) throw new Error('the market mood could not be read');
  return rows;
}

export async function readMarketMood(
  nowMs: number = Date.now(),
  fetchImpl: typeof fetch = fetch,
  url: string | undefined = env.NEXT_PUBLIC_SUPABASE_URL,
  key: string | undefined = env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
): Promise<MoodRead> {
  if (!url || !key) return { status: 'none' };
  if (memo && fresh(memo.at, nowMs)) return memo.read;
  try {
    const rows = z.array(z.object({ mood: moodSchema.nullish() })).parse(await ask(`select=mood:summary->mood&order=as_of.desc&limit=${NEWEST}`, url, key, fetchImpl));
    const moods = rows.flatMap((row) => (row.mood ? [row.mood] : []));
    const latest = moods[0];
    const read: MoodRead = latest ? { status: 'ok', latest, before: moods.find((mood) => mood.reading !== null && mood.as_of < latest.as_of) ?? null } : { status: 'empty' };
    memo = { at: nowMs, read };
    return read;
  } catch {
    return { status: 'failed' };
  }
}

const pastRow = z.object({ day: z.string().nullish(), reading: z.number().min(0).max(100).nullish() });

/** The past year's readings, or null when they could not be read. A US holiday repeats the day before it, kept once. */
export async function readMoodPast(
  nowMs: number = Date.now(),
  fetchImpl: typeof fetch = fetch,
  url: string | undefined = env.NEXT_PUBLIC_SUPABASE_URL,
  key: string | undefined = env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  readIndex: (symbol: string) => Promise<IndexSeries | null> = indexSeries,
): Promise<MoodPast | null> {
  if (!url || !key) return null;
  if (pastMemo && fresh(pastMemo.at, nowMs)) return pastMemo.past;
  try {
    const rows = z.array(pastRow).parse(await ask(`select=day:summary->mood->>as_of,reading:summary->mood->reading&order=as_of.desc&limit=${YEAR_ROWS}`, url, key, fetchImpl));
    const byDay = new Map<string, number | null>();
    for (const { day, reading } of rows) if (day && !byDay.has(day)) byDay.set(day, reading ?? null);
    const last = [...byDay.keys()].sort().at(-1);
    const days = last ? [...byDay.keys()].filter((day) => Date.parse(last) - Date.parse(day) <= YEAR_MS).sort() : [];
    const index = days.length > 1 ? await readIndex('^GSPC') : null;
    const closes = index && new Map(index.dates.map((day, at) => [day, index.closes[at] ?? null]));
    const past = { days, readings: days.map((day) => byDay.get(day) ?? null), index: closes && days.map((day) => closes.get(day) ?? null) };
    pastMemo = { at: nowMs, past };
    return past;
  } catch {
    return null;
  }
}
