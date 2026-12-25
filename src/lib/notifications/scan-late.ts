/**
 * Is the newest finished scan older than it should be? If so, the owner is told once, and once more when
 * scans are back.
 *
 * It is asked at each start of the briefings job (api/notifications/briefings), beside the briefing and never
 * in its way: every step has a short limit, every failure is swallowed, and the briefing's answer does not
 * depend on it. Only the owner's ops chat is written to (owner-alert.ts). Without that chat set, nothing is
 * read, marked or sent.
 *
 * Late: a US trading day in New York, and no scan has finished for LATE_AFTER_MS. The scan runs round the
 * clock, so the hour does not change the limit. A weekend or a US market holiday never rings; a scan still
 * missing on the next trading day does. A run of any result counts, one the market-hours guard skipped
 * included: this asks whether scans are being started and finished, and a failed scan pages on its own.
 *
 * Once per outage: two rows in `read_claims` (migration 127). The told row says whether the owner has been
 * told, 'held' for yes. It is written only after Telegram has accepted the message, so it is never ahead of
 * what was sent. The sending row stops two starts that overlap from both sending. It holds for SENDING_MS and
 * then lapses on its own, so a start that stopped half way, or a write that landed late, holds up no later
 * start: they are ten minutes apart. When it is not known whether a message or its record went through, the
 * next start sends again: a message too many, never an outage nobody heard about.
 */
import { createHash } from 'node:crypto';
import { sydneyTime } from '@/lib/ai/pool-tally';
import { isTradingDayOn, nyParts } from '@/lib/market-calendar';
import type { SupabaseLike } from '@/lib/subscribe-store';
import { within, type Answer } from '@/lib/updates/saved-read-shape';
import { ownerAlertReady, sendOwnerAlert } from './owner-alert';

/**
 * Two starts an hour are scheduled. Over the 36 days to 26 December 2026 (1,756 gaps, weekends included) the
 * longest time between two finished scans was 1.3 hours, so three hours is a stop and not a slow hour.
 */
export const LATE_AFTER_MS = 3 * 3_600_000;
/** How long the database gets for each step. */
const STEP_LIMIT_MS = 1_500;

const TABLE = 'read_claims';
/** Two rows for good: a hash of each name, with no reader in it. */
export const rowOf = (name: string): string => createHash('sha256').update(name).digest('hex');
export const TOLD_ROW = rowOf('scan-late:owner-told');
export const SENDING_ROW = rowOf('scan-late:sending');
/** Longer than one whole check can take (under 15 seconds), and shorter than the ten minutes between starts. */
export const SENDING_MS = 2 * 60_000;

export type ScanCheck = 'off' | 'unknown' | 'current' | 'closed_day' | 'already_told' | 'told_late' | 'told_back' | 'not_sent';

export const step = async (work: PromiseLike<unknown>): Promise<Answer> => (await within(STEP_LIMIT_MS, work)) as Answer;

/** When the newest finished run ended, or null when there is none. Throws when the database cannot say. */
async function newestFinish(client: SupabaseLike): Promise<number | null> {
  const { data, error } = await step(
    client
      .from('stock_scanner_runs')
      .select('finished_at')
      .eq('job_name', 'hourly_stock_scanner')
      .not('finished_at', 'is', null)
      .order('started_at', { ascending: false })
      .limit(1),
  );
  if (error || !Array.isArray(data)) throw new Error('unreadable');
  const at = Date.parse(String((data[0] as { finished_at?: string } | undefined)?.finished_at));
  return Number.isFinite(at) ? at : null;
}

/** Whether the owner has been told of an outage that has not been called over. Throws when the database cannot say. */
async function ownerTold(client: SupabaseLike): Promise<boolean> {
  const { data, error } = await step(client.from(TABLE).select('state').eq('claim_hash', TOLD_ROW).limit(1));
  if (error || !Array.isArray(data)) throw new Error('unreadable');
  return (data[0] as { state?: string } | undefined)?.state === 'held';
}

/** True for the one start that may send now. `row` is the message's own hold, so one kind never holds up another. */
export async function takeSending(client: SupabaseLike, nowMs: number, row: string = SENDING_ROW): Promise<boolean> {
  const claimed_at = new Date(nowMs).toISOString();
  const made = await step(client.from(TABLE).insert({ claim_hash: row, state: 'held', claimed_at }));
  if (!made.error) return true;
  if (made.error.code !== '23505') return false;
  const lapsed = new Date(nowMs - SENDING_MS).toISOString();
  const taken = await step(client.from(TABLE).update({ claimed_at }).eq('claim_hash', row).lt('claimed_at', lapsed).select('claim_hash'));
  return !taken.error && Array.isArray(taken.data) && taken.data.length > 0;
}

/** Sends, and only then records what the owner now knows. */
async function tell(client: SupabaseLike, nowMs: number, state: 'held' | 'released', text: string): Promise<boolean> {
  if (!(await takeSending(client, nowMs)) || !(await sendOwnerAlert(text))) return false;
  try {
    await step(client.from(TABLE).upsert({ claim_hash: TOLD_ROW, state, claimed_at: new Date(nowMs).toISOString() }, { onConflict: 'claim_hash' }));
  } catch {
    // The message went. Without its record the next start sends it again.
  }
  return true;
}

/** Never throws. The answer is for tests: the job's reply does not carry it. */
export async function checkScanIsCurrent(client: SupabaseLike, nowMs: number): Promise<ScanCheck> {
  try {
    if (!ownerAlertReady()) return 'off';
    const [finished, told] = await Promise.all([newestFinish(client), ownerTold(client)]);
    if (finished === null) return 'unknown';

    if (nowMs - finished <= LATE_AFTER_MS) {
      if (!told) return 'current';
      const text = ['Lyra: scans are back.', `The newest one finished at ${sydneyTime(finished)}.`].join('\n');
      return (await tell(client, nowMs, 'released', text)) ? 'told_back' : 'not_sent';
    }

    if (told) return 'already_told';
    if (!isTradingDayOn(nyParts(new Date(nowMs)).date, 'US')) return 'closed_day';
    const text = [
      `Lyra: no scan has finished since ${sydneyTime(finished)}.`,
      'One is expected every hour, so prices and scores in the app may be old.',
      'The scheduled jobs on GitHub are the place to look.',
      'One more message comes when scans are back.',
    ].join('\n');
    return (await tell(client, nowMs, 'held', text)) ? 'told_late' : 'not_sent';
  } catch {
    return 'unknown';
  }
}
