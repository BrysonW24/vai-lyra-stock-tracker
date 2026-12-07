/**
 * The weekly loop report: for each message type, how many readers stopped, how many rated it up, how
 * many replied and how many logged a trade after - and which type is doing worst. Counts only, from
 * the ledger (./ledger.ts). When switched on (LOOP_REPORT_ENABLED=1) it goes to the circle's owners on Friday evening, Sydney time.
 */
import { upstashRedis, type RedisCommand } from '@/lib/circle/store';
import { MESSAGE_TYPES, totals, type MessageType, type Metric, type Totals } from '@/lib/messaging/ledger';

/** Below this many sends a rate says nothing, so a type cannot be named worst. */
export const MIN_SENDS = 20;

export interface TypeLoop {
  type: MessageType;
  sends: number;
  /** Stops, switch-offs and pauses per send. */
  stopRate: number | null;
  ratedUpShare: number | null;
  ratings: number;
  /** "Why?" taps and answers per send. */
  replyRate: number | null;
  tradedRate: number | null;
}

export function loopByType(counts: Totals): TypeLoop[] {
  return MESSAGE_TYPES.flatMap((type): TypeLoop[] => {
    const sum = (...metrics: Metric[]) =>
      Object.entries(counts).reduce((total, [field, value]) => {
        const [fieldType, , metric, tier] = field.split('|');
        // The all-sizes rows only: a size row counts the same message again.
        return fieldType === type && tier === 'all' && metrics.includes(metric as Metric) ? total + value : total;
      }, 0);
    // A question is counted as it is asked; every other message as the service takes it.
    const sends = sum('accepted') || sum('asked');
    const stops = sum('stopped', 'switched_off', 'paused');
    const up = sum('rated_up');
    const ratings = up + sum('rated_down');
    if (!sends && !stops && !ratings) return [];
    const perSend = (value: number) => (sends ? value / sends : null);
    return [{ type, sends, stopRate: perSend(stops), ratedUpShare: ratings ? up / ratings : null, ratings, replyRate: perSend(sum('asked_why', 'answered')), tradedRate: perSend(sum('traded_after')) }];
  });
}

/** Most stops per send first, then fewest rated up, then fewest replies. Null when no type has enough sends. */
export function worstType(rows: TypeLoop[]): TypeLoop | null {
  const judged = rows.filter((row) => row.sends >= MIN_SENDS);
  judged.sort((a, b) => (b.stopRate ?? 0) - (a.stopRate ?? 0) || (a.ratedUpShare ?? 1) - (b.ratedUpShare ?? 1) || (a.replyRate ?? 0) - (b.replyRate ?? 0));
  return judged[0] ?? null;
}

const percent = (value: number | null) => (value === null ? 'none yet' : `${Math.round(value * 100)}%`);

export function loopReport(counts: Totals, days: number): string {
  const rows = loopByType(counts);
  if (!rows.length) return `Messaging loop, last ${days} days: nothing recorded.`;
  const worst = worstType(rows);
  return [
    `Messaging loop, last ${days} days`,
    worst
      ? `Doing worst: ${worst.type} (stopped ${percent(worst.stopRate)}, rated up ${percent(worst.ratedUpShare)}, replied ${percent(worst.replyRate)}).`
      : `No type has ${MIN_SENDS} sends yet, so none is named worst.`,
    ...rows.map(
      (row) =>
        `- ${row.type}: ${row.sends} sent, stopped ${percent(row.stopRate)}, rated up ${percent(row.ratedUpShare)}${row.ratings ? ` of ${row.ratings}` : ''}, replied ${percent(row.replyRate)}, traded within a day ${percent(row.tradedRate)}`,
    ),
  ].join('\n');
}

export const isSydneyFriday = (nowMs: number): boolean => new Intl.DateTimeFormat('en-AU', { timeZone: 'Australia/Sydney', weekday: 'short' }).format(nowMs) === 'Fri';

/** The Sydney calendar date, YYYY-MM-DD: the same clock the Friday test uses. */
const sydneyDay = (nowMs: number): string => new Intl.DateTimeFormat('en-CA', { timeZone: 'Australia/Sydney' }).format(nowMs);

export interface LoopReportIo {
  ownerIds: () => Promise<string[]>;
  send: (chatId: string, text: string, idempotencyKey: string) => Promise<unknown>;
  redis?: RedisCommand;
}

/**
 * Send the week's report to the owners, once a Friday. Returns how many it went to.
 * OFF unless LOOP_REPORT_ENABLED is exactly '1': merging this code sends nothing to anyone.
 */
export async function sendWeeklyLoopReport(io: LoopReportIo, nowMs: number = Date.now()): Promise<number> {
  if (process.env.LOOP_REPORT_ENABLED !== '1' || !isSydneyFriday(nowMs)) return 0;
  const redis = io.redis ?? upstashRedis;
  const owners = await io.ownerIds();
  if (!owners.length) return 0;
  const day = sydneyDay(nowMs);
  if (!(await redis(['SET', `lyra:msg:once:report:${day}`, 1, 'NX', 'EX', 604_800]))) return 0;
  const text = loopReport(await totals(7, redis, nowMs), 7);
  await Promise.all(owners.map((id) => io.send(id, text, `loop-report:${day}:${id}`)));
  return owners.length;
}
