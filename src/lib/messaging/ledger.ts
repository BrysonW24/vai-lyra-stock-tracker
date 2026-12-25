/**
 * How messaging performs: counts by day, message type and channel - never a name, a chat id, an
 * address or a word anyone typed. Every field is built from closed lists, so nothing personal can
 * reach the key space. Kept in the shared Redis for LEDGER_DAYS days.
 */
import { upstashRedis, type RedisCommand } from '@/lib/circle/store';
import type { CapTier } from '@/lib/preferences/profile';

export const MESSAGE_TYPES = ['daily_read', 'briefing', 'morning_guide', 'circle_morning', 'circle_evening', 'market_read', 'goal_message', 'alert', 'question', 'fun_fact', 'cue'] as const;
export const CHANNELS = ['telegram', 'email', 'app', 'slack', 'whatsapp'] as const;
/** `accepted` = Telegram or the email service took it. Neither can tell us it was read. */
export const METRICS = [
  'accepted', 'failed', 'rated_up', 'rated_down', 'asked_why', 'muted_name', 'why_correctness', 'why_relevance', 'why_breadth', 'why_insight', 'why_clarity', 'why_freshness',
  'asked', 'answered', 'ignored', 'paused', 'stopped', 'switched_off', 'relevance_sum', 'relevance_count', 'traded_after',
] as const;

export type MessageType = (typeof MESSAGE_TYPES)[number];
export type Channel = (typeof CHANNELS)[number];
export type Metric = (typeof METRICS)[number];

export interface LedgerEvent {
  type: MessageType;
  channel: Channel;
  metric: Metric;
  /** The reader's chosen size this count belongs to; omitted for the all-sizes total. */
  tier?: CapTier;
  /** Which model and prompt wrote it ("gemma-4-e4b/v2"); omitted when code alone did. Lets the report sit beside the offline exam. */
  writer?: string;
}

export const LEDGER_DAYS = 120;
const PREFIX = 'lyra:msg:';
const dayOf = (ms: number) => new Date(ms).toISOString().slice(0, 10);
/** A model and prompt label, cut to a safe alphabet so it can never break a field or carry anything personal. */
const writerLabel = (writer: string | undefined): string => (writer ?? '').toLowerCase().replace(/[^a-z0-9._/:-]/g, '').slice(0, 60) || 'code';
const fieldOf = (event: LedgerEvent) => [event.type, event.channel, event.metric, event.tier ?? 'all', writerLabel(event.writer)].join('|');

/** Count something. A ledger that cannot be written never stops a message: it returns false. */
export async function record(event: LedgerEvent, count = 1, redis: RedisCommand = upstashRedis, nowMs: number = Date.now()): Promise<boolean> {
  try {
    const key = `${PREFIX}${dayOf(nowMs)}`;
    await redis(['HINCRBY', key, fieldOf(event), Math.round(count)]);
    await redis(['EXPIRE', key, LEDGER_DAYS * 86_400]);
    return true;
  } catch {
    return false;
  }
}

/** One send's outcome. Only a copy the service took or refused is counted: a demo log or a duplicate that was held back is neither. */
export async function countSend(type: MessageType | null, channel: Channel, status: string): Promise<boolean> {
  const metric = status === 'sent' ? 'accepted' : status === 'failed' ? 'failed' : null;
  return type && metric ? record({ type, channel, metric }) : false;
}

const REPORTS = new Set(['ai_briefing', 'daily_digest', 'weekly_report', 'monthly_review', 'quarterly_review', 'yearly_review']);
/** The account router's event types as ledger types; a test message is not counted. */
export const typeForNotification = (type: string): MessageType | null => (type === 'test_notification' ? null : REPORTS.has(type) ? 'briefing' : 'alert');

const GENERATORS: Record<string, MessageType> = { daily_read: 'daily_read', ai_briefing: 'briefing', morning_guide: 'morning_guide' };
/** Which message a rated generation row (ai_runs.agent_name) was. */
export const typeForGenerator = (agentName: string): MessageType | null => GENERATORS[agentName] ?? null;

/** One message's relevance (0 to 1), kept as thousandths so the counts stay whole numbers. */
export async function recordRelevance(event: Omit<LedgerEvent, 'metric'>, relevance: number | null, redis: RedisCommand = upstashRedis, nowMs: number = Date.now()): Promise<void> {
  if (relevance === null) return;
  await record({ ...event, metric: 'relevance_sum' }, relevance * 1000, redis, nowMs);
  await record({ ...event, metric: 'relevance_count' }, 1, redis, nowMs);
}

export type Totals = Record<string, number>;

export async function totals(days = 7, redis: RedisCommand = upstashRedis, nowMs: number = Date.now()): Promise<Totals> {
  const out: Totals = {};
  for (let back = 0; back < days; back += 1) {
    const raw = await redis(['HGETALL', `${PREFIX}${dayOf(nowMs - back * 86_400_000)}`]);
    // Upstash answers HGETALL as a flat [field, value, ...] list.
    const flat = Array.isArray(raw) ? raw.map(String) : [];
    for (let index = 0; index + 1 < flat.length; index += 2) out[flat[index]!] = (out[flat[index]!] ?? 0) + (Number(flat[index + 1]) || 0);
  }
  return out;
}

/** The report, one line per message type, channel and size, in plain words. */
export function formatReport(counts: Totals, days: number): string {
  const rows = new Map<string, Record<string, number>>();
  for (const [field, value] of Object.entries(counts)) {
    const [type, channel, metric, tier, writer] = field.split('|');
    if (!type || !channel || !metric || !tier || !writer) continue;
    const key = `${type} by ${channel}${tier === 'all' ? '' : `, ${tier} followers`}, written by ${writer}`;
    rows.set(key, { ...rows.get(key), [metric]: value });
  }
  if (rows.size === 0) return `Nothing recorded in the last ${days} days.`;
  const lines = [...rows.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([key, row]) => {
    const parts = METRICS.filter((metric) => !metric.startsWith('relevance_') && row[metric]).map((metric) => `${metric.replace('_', ' ')} ${row[metric]}`);
    if (row.relevance_count) parts.push(`relevance ${Math.round((row.relevance_sum ?? 0) / row.relevance_count / 10)}%`);
    return `${key}: ${parts.join(', ')}`;
  });
  return [`Messaging, last ${days} days (accepted = taken by Telegram or the email service, not proof it was read)`, ...lines].join('\n');
}
