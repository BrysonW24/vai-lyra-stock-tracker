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
 * Once per outage: one row in `read_claims` (migration 127) says whether the owner has been told. 'held' is
 * told, 'released' is not. Only the start that moves the row sends the message, and a message Telegram did
 * not accept moves the row back, so the next start tries again. A slow yes can therefore repeat a message;
 * the other way round an outage could go untold.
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
/** One row for good: a hash of this name, with no reader in it. */
export const SCAN_LATE_ROW = createHash('sha256').update('scan-late:owner-told').digest('hex');

type Mark = 'held' | 'released';
export type ScanCheck = 'off' | 'unknown' | 'current' | 'closed_day' | 'already_told' | 'told_late' | 'told_back' | 'not_sent';

const step = async (work: PromiseLike<unknown>): Promise<Answer> => (await within(STEP_LIMIT_MS, work)) as Answer;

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

/** Moves the row from one mark to the other. True for the one start that moved it. `stamp` names that start. */
async function move(client: SupabaseLike, from: Mark, to: Mark, stamp: string): Promise<boolean> {
  const { data, error } = await step(
    client.from(TABLE).update({ state: to, claimed_at: stamp }).eq('claim_hash', SCAN_LATE_ROW).eq('state', from).select('claim_hash'),
  );
  if (error) throw new Error('unmoved');
  return Array.isArray(data) && data.length > 0;
}

async function markTold(client: SupabaseLike, stamp: string): Promise<boolean> {
  const { error } = await step(client.from(TABLE).insert({ claim_hash: SCAN_LATE_ROW, state: 'held', claimed_at: stamp }));
  if (!error) return true;
  // 23505: the row is there from an earlier outage, or from this one.
  if (error.code !== '23505') throw new Error('unmarked');
  return move(client, 'released', 'held', stamp);
}

/** Undoes this start's own move and no other start's: the stamp has to match. */
async function undo(client: SupabaseLike, to: Mark, stamp: string): Promise<void> {
  try {
    await step(client.from(TABLE).update({ state: to }).eq('claim_hash', SCAN_LATE_ROW).eq('claimed_at', stamp));
  } catch {
    // The row stays as it is. Nothing here may reach the briefing.
  }
}

/** Marks the row, then sends. Whatever stops the message puts the mark back. */
async function tell(client: SupabaseLike, mark: () => Promise<boolean>, before: Mark, stamp: string, text: string): Promise<'sent' | 'not_mine' | 'not_sent'> {
  try {
    if (!(await mark())) return 'not_mine';
    if (await sendOwnerAlert(text)) return 'sent';
  } catch {
    // The database did not answer in time and may still have moved the row: put it back below.
  }
  await undo(client, before, stamp);
  return 'not_sent';
}

/** Never throws. The answer is for tests: the job's reply does not carry it. */
export async function checkScanIsCurrent(client: SupabaseLike, nowMs: number): Promise<ScanCheck> {
  try {
    if (!ownerAlertReady()) return 'off';
    const finished = await newestFinish(client);
    if (finished === null) return 'unknown';
    const stamp = new Date(nowMs).toISOString();

    if (nowMs - finished <= LATE_AFTER_MS) {
      const text = ['Lyra: scans are back.', `The newest one finished at ${sydneyTime(finished)}.`].join('\n');
      const told = await tell(client, () => move(client, 'held', 'released', stamp), 'held', stamp, text);
      return told === 'sent' ? 'told_back' : told === 'not_mine' ? 'current' : 'not_sent';
    }

    if (!isTradingDayOn(nyParts(new Date(nowMs)).date, 'US')) return 'closed_day';
    const text = [
      `Lyra: no scan has finished since ${sydneyTime(finished)}.`,
      'One is expected every hour, so prices and scores in the app may be old.',
      'The scheduled jobs on GitHub are the place to look.',
      'One more message comes when scans are back.',
    ].join('\n');
    const told = await tell(client, () => markTold(client, stamp), 'released', stamp, text);
    return told === 'sent' ? 'told_late' : told === 'not_mine' ? 'already_told' : 'not_sent';
  } catch {
    return 'unknown';
  }
}
