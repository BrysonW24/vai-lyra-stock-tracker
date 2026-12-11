/**
 * The free pool's daily tally and its tripwire.
 *
 * The pool's caps and cooling keys expire on their own, so nobody could say how often the pool ran
 * out. Each day now keeps a count in the shared store, /ai-ops reads the last week back, and the
 * first time in a day that the pool cannot answer, the operator is told once on their ops chat
 * (OPS_TELEGRAM_BOT_TOKEN + OPS_TELEGRAM_CHAT_ID on the app's host; without them the count still
 * shows on /ai-ops). Counting never fails or delays an answer on its own account: every error is
 * swallowed. Counts only - no question, no reader.
 */
import { sharedStoreConfigured, upstashCommand } from '@/lib/cache';

export type PoolCount = 'answered' | 'could_not_answer' | 'over_daily_ceiling' | 'house_fallback';

export interface PoolDay {
  date: string;
  answered: number;
  could_not_answer: number;
  over_daily_ceiling: number;
  /** Open-first: the pool could not answer an entitled reader, so the house key did (a paid call). */
  house_fallback: number;
}

const KEEP_SECONDS = 35 * 86_400;
const ALERT_TIMEOUT_MS = 3_000;

const memory = new Map<string, number>();
const alertedInMemory = new Set<string>();

/** The tally's day is the operator's own day: Sydney, not UTC. 'en-CA' formats as YYYY-MM-DD. */
const SYDNEY_DAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'Australia/Sydney', year: 'numeric', month: '2-digit', day: '2-digit' });
const day = (nowMs: number) => SYDNEY_DAY.format(new Date(nowMs));
/** The calendar date `back` days before a YYYY-MM-DD date - by date, so a 23 or 25 hour day never skips or repeats one. */
const daysBefore = (date: string, back: number): string => {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d - back)).toISOString().slice(0, 10);
};
const tallyKey = (date: string) => `pool:day:${date}`;

/** When it happened, in the operator's own zone (Sydney). */
export function sydneyTime(nowMs: number): string {
  return `${new Intl.DateTimeFormat('en-AU', { timeZone: 'Australia/Sydney', weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true }).format(new Date(nowMs))} Sydney time`;
}

async function raiseTripwire(date: string, what: PoolCount, nowMs: number): Promise<void> {
  const token = process.env.OPS_TELEGRAM_BOT_TOKEN?.trim();
  const chat = process.env.OPS_TELEGRAM_CHAT_ID?.trim();
  if (!token || !chat) return;
  const claim = `pool:alerted:${date}`;
  if (sharedStoreConfigured()) {
    if ((await upstashCommand(['SET', claim, '1', 'NX', 'EX', 2 * 86_400])) !== 'OK') return;
  } else {
    if (alertedInMemory.has(claim)) return;
    alertedInMemory.add(claim);
  }
  const why = what === 'over_daily_ceiling' ? 'the daily ceiling is spent' : 'no provider answered';
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chat, text: `Lyra: the free model pool could not answer a request at ${sydneyTime(nowMs)}: ${why}. Readers get the figures without commentary. Counts are on /ai-ops.` }),
      signal: AbortSignal.timeout(ALERT_TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(`telegram ${res.status}`);
  } catch {
    // Not delivered: give the claim back so the next failure tries again.
    alertedInMemory.delete(claim);
    if (sharedStoreConfigured()) await upstashCommand(['DEL', claim]);
  }
}

export async function countPool(what: PoolCount, nowMs: number): Promise<void> {
  const date = day(nowMs);
  try {
    if (sharedStoreConfigured()) {
      await upstashCommand(['HINCRBY', tallyKey(date), what, 1]);
      await upstashCommand(['EXPIRE', tallyKey(date), KEEP_SECONDS]);
    } else {
      const key = `${tallyKey(date)}:${what}`;
      memory.set(key, (memory.get(key) ?? 0) + 1);
    }
    if (what !== 'answered' && what !== 'house_fallback') await raiseTripwire(date, what, nowMs);
  } catch {
    // Counting is never a reason to fail an answer.
  }
}

/** Newest first. `shared: false` means these are one server instance's counts only. */
export async function loadPoolTally(days = 7, nowMs: number = Date.now()): Promise<{ shared: boolean; days: PoolDay[] } | null> {
  const shared = sharedStoreConfigured();
  try {
    const out: PoolDay[] = [];
    for (let back = 0; back < days; back += 1) {
      const date = daysBefore(day(nowMs), back);
      const counts: PoolDay = { date, answered: 0, could_not_answer: 0, over_daily_ceiling: 0, house_fallback: 0 };
      const fields = ['answered', 'could_not_answer', 'over_daily_ceiling', 'house_fallback'] as const;
      if (shared) {
        const values = (await upstashCommand(['HMGET', tallyKey(date), ...fields])) as (string | number | null)[] | null;
        fields.forEach((field, i) => (counts[field] = Number(values?.[i] ?? 0)));
      } else {
        fields.forEach((field) => (counts[field] = memory.get(`${tallyKey(date)}:${field}`) ?? 0));
      }
      out.push(counts);
    }
    return { shared, days: out };
  } catch {
    return null;
  }
}

/** Test hook - the in-memory counts are process-global. */
export function resetPoolTallyForTests(): void {
  memory.clear();
  alertedInMemory.clear();
}
