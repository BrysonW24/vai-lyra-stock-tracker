import { env } from '@/lib/env';
import { holdingUpOf, turningOf, type HoldingUp, type Turning } from './turning';

/** `none`: no database here (Solo), so nothing is drawn. `waiting`: the evening job has not stored these figures yet, which the page says. */
export type TurningRead = { status: 'none' } | { status: 'waiting' } | { status: 'failed' } | { status: 'ok'; holding: HoldingUp | null; turning: Turning | null };

const TIMEOUT_MS = 4_000;
/** The figures change once a day, so one server instance asks at most this often. */
const MEMO_MS = 10 * 60_000;
let memo: { at: number; read: TurningRead } | null = null;
export function resetTurningForTests(): void {
  memo = null;
}

/** Evenings asked for. One on which too little could be fetched is stored without a figure, so the one before it is shown, with its own day. */
const EVENINGS = 10;

/** The newest evening that has each figure, from `indicator_summaries`: market facts only, which anyone may read. Never throws. */
export async function readTurning(
  nowMs: number = Date.now(),
  fetchImpl: typeof fetch = fetch,
  url: string | undefined = env.NEXT_PUBLIC_SUPABASE_URL,
  key: string | undefined = env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
): Promise<TurningRead> {
  if (!url || !key) return { status: 'none' };
  if (memo && nowMs >= memo.at && nowMs - memo.at < MEMO_MS) return memo.read;
  try {
    const res = await fetchImpl(`${url}/rest/v1/indicator_summaries?select=as_of,summary&order=as_of.desc&limit=${EVENINGS}`, {
      headers: { apikey: key, Authorization: `Bearer ${key}` }, cache: 'no-store', signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const rows: unknown = res.ok ? await res.json() : null;
    if (!Array.isArray(rows)) return { status: 'failed' };
    const summaries = rows.map((row: { summary?: Record<string, unknown> | null } | null) => row?.summary);
    const newest = <T,>(figure: (summary: Record<string, unknown> | null | undefined) => T | null) => summaries.reduce<T | null>((found, summary) => found ?? figure(summary), null);
    const holding = newest((summary) => holdingUpOf(summary?.holding_up));
    const turning = newest((summary) => turningOf(summary?.themes_against_index));
    const read: TurningRead = holding || turning ? { status: 'ok', holding, turning } : { status: 'waiting' };
    memo = { at: nowMs, read };
    return read;
  } catch {
    return { status: 'failed' };
  }
}
