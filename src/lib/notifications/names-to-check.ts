/**
 * A ticker can pass to another company. The hourly scan then holds the name back, and Lyra stays without it until
 * somebody puts the saved name right. This tells the owner, once for each ticker, that a name needs checking.
 *
 * It is asked beside the stopped-scan check, at each start of the briefings job, and in the same way: only the owner's
 * ops chat is written to (owner-alert.ts), every failure is swallowed, and the job's answer does not depend on it.
 *
 * It reads the scan's own record of what it held back (`payload.not_scored_reasons`, workers/stock_scanner/main.py).
 * That record is of the companies Lyra scans for everybody, never of what a reader holds or watches, so the message
 * says nothing about either. Nothing is logged, and nothing is renamed here.
 *
 * Once for each ticker: a row in `read_claims` (migration 127), a hash with no reader in it, written only after
 * Telegram has accepted the message.
 */
import type { SupabaseLike } from '@/lib/subscribe-store';
import { ownerAlertReady, sendOwnerAlert } from './owner-alert';
import { rowOf, step, takeSending } from './scan-late';

const TABLE = 'read_claims';
export const NAMES_SENDING_ROW = rowOf('name-check:sending');
export const nameToldRow = (symbol: string): string => rowOf(`name-check:told:${symbol}`);
/** The rest go at the next start, so a first night with many never makes one endless message. */
export const NAMES_IN_ONE_MESSAGE = 10;

export type NamesCheck = 'off' | 'unknown' | 'none' | 'already_told' | 'told' | 'not_sent';

/**
 * The line for one held-back ticker, or null when it was held back for something else (old prices, a jump in price).
 * The words are `unhealthy_reason`'s (workers/stock_scanner/ticker_health.py), and tests/test_name_check_words.py
 * fails if they change there. The scan cuts a long reason short, so the closing mark may be missing.
 */
export function nameLine(symbol: string, reason: unknown): string | null {
  if (typeof reason !== 'string') return null;
  const company = /^the provider calls it "(.+?)", we call it "(.+?)"?$/.exec(reason);
  if (company) return `${symbol}: Lyra calls it "${company[2]}", but the price source now calls it "${company[1]}".`;
  const fund = /^the symbol now trades as a fund \((.+?)\)?$/.exec(reason);
  return fund ? `${symbol}: the price source now gives a fund, "${fund[1]}".` : null;
}

/**
 * The line for each ticker held back for its name by both of the two newest scans. One odd answer from the source is
 * not enough, as the message is never taken back. Throws when the database cannot say.
 */
async function namesHeldBack(client: SupabaseLike): Promise<Map<string, string>> {
  const { data, error } = await step(
    client
      .from('stock_scanner_runs')
      .select('reasons:payload->not_scored_reasons')
      .eq('job_name', 'hourly_stock_scanner')
      .not('payload->not_scored_reasons', 'is', null)
      .order('started_at', { ascending: false })
      .limit(2),
  );
  if (error || !Array.isArray(data)) throw new Error('unreadable');
  const [newest, before] = (data as Array<{ reasons?: Record<string, unknown> | null }>).map(({ reasons }) => reasons ?? {});
  const lines = new Map<string, string>();
  for (const [symbol, reason] of Object.entries(newest ?? {})) {
    const line = nameLine(symbol, reason);
    if (line && nameLine(symbol, before?.[symbol])) lines.set(symbol, line);
  }
  return lines;
}

/** The tickers the owner has not been told about. Throws when the database cannot say. */
async function untold(client: SupabaseLike, symbols: string[]): Promise<string[]> {
  const { data, error } = await step(client.from(TABLE).select('claim_hash').in('claim_hash', symbols.map(nameToldRow)).limit(symbols.length));
  if (error || !Array.isArray(data)) throw new Error('unreadable');
  const told = new Set((data as Array<{ claim_hash: string }>).map((row) => row.claim_hash));
  return symbols.filter((symbol) => !told.has(nameToldRow(symbol)));
}

/** Never throws. The answer is for tests: the job's reply does not carry it. */
export async function checkNamesStillMatch(client: SupabaseLike, nowMs: number): Promise<NamesCheck> {
  try {
    if (!ownerAlertReady()) return 'off';
    const held = await namesHeldBack(client);
    if (!held.size) return 'none';
    const due = (await untold(client, [...held.keys()].sort())).slice(0, NAMES_IN_ONE_MESSAGE);
    if (!due.length) return 'already_told';
    const text = [
      due.length === 1 ? 'Lyra: a company name needs checking.' : `Lyra: ${due.length} company names need checking.`,
      ...due.map((symbol) => held.get(symbol)!),
      'Lyra gives no new score until the saved name is right.',
      'It has renamed nothing.',
      'Each ticker is sent once.',
    ].join('\n');
    if (!(await takeSending(client, nowMs, NAMES_SENDING_ROW)) || !(await sendOwnerAlert(text))) return 'not_sent';
    try {
      const claimed_at = new Date(nowMs).toISOString();
      const rows = due.map((symbol) => ({ claim_hash: nameToldRow(symbol), state: 'held', claimed_at }));
      await step(client.from(TABLE).upsert(rows, { onConflict: 'claim_hash' }));
    } catch {
      // The message went. Without its record the next start sends it again.
    }
    return 'told';
  } catch {
    return 'unknown';
  }
}
