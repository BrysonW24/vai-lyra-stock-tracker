/**
 * Decision journal: your reason for a trade, the engine's reading when you wrote it, and where the
 * price was 30 and 90 days later. Your words and measured prices - nothing here is advice.
 *
 * With an account the reasons live in `trade_reasons` (/api/trades/reasons). Solo trades, signed-out
 * browsers and a database without that table keep them in this browser, under a key per account.
 */

import { setDay } from '@/lib/level-splits';

export interface TradeReason {
  tradeLogId: string;
  reason: string;
  /** The engine's reading when the reason was written; null when written more than a day later. */
  engineScore: number | null;
  engineStatus: string | null;
  createdAt: string;
}

export interface PriceSeries {
  /** YYYY-MM-DD, oldest first */
  dates: string[];
  closes: number[];
}

export const REASON_MAX = 500;
export const OUTCOME_DAYS = [30, 90] as const;

const DAY_MS = 86_400_000;
const KEY = 'lyra.trade.reasons';

export const cleanReason = (value: unknown): string => (typeof value === 'string' ? value.trim().slice(0, REASON_MAX) : '');

/** A reading taken now only describes the trade if the trade was within the last day. */
export function readingStillApplies(tradeAt: string, now: Date = new Date()): boolean {
  const age = now.getTime() - Date.parse(tradeAt);
  return Number.isFinite(age) && age <= DAY_MS;
}

export const daysAfterTrade = (tradeAt: string, writtenAt: string): number =>
  Math.max(0, Math.floor((Date.parse(writtenAt) - Date.parse(tradeAt)) / DAY_MS));

export type Outcome = { days: number; state: 'measured'; changePct: number } | { days: number; state: 'not-yet' | 'no-price' };

const addDays = (day: string, days: number): string => new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);

/**
 * The price change from the close on the day of the trade to the first close on or after the target
 * day. Close to close from one series, so a later share split cannot invent a gain or a loss.
 */
export function outcomeAfter(series: PriceSeries | null, tradeAt: string, days: number, today: Date = new Date()): Outcome {
  // One basis for every day here: the exchange (New York) day, which is also what the price series is dated in. A UTC trade day beside another zone's today put an outcome a day out.
  const tradeDay = setDay(tradeAt) ?? tradeAt.slice(0, 10);
  const target = addDays(tradeDay, days);
  if (target >= (setDay(today.toISOString()) ?? today.toISOString().slice(0, 10))) return { days, state: 'not-yet' };
  if (!series) return { days, state: 'no-price' };
  let start = -1;
  for (let i = 0; i < series.dates.length && series.dates[i] <= tradeDay; i += 1) start = i;
  const end = series.dates.findIndex((date) => date >= target);
  const from = series.closes[start];
  const to = series.closes[end];
  // A start or end far from its day means the history does not cover this trade.
  const near = (date: string | undefined, day: string) => !!date && Math.abs(Date.parse(date) - Date.parse(day)) <= 10 * DAY_MS;
  if (!near(series.dates[start], tradeDay) || !near(series.dates[end], target) || !(from > 0) || !(to > 0)) return { days, state: 'no-price' };
  return { days, state: 'measured', changePct: (to / from - 1) * 100 };
}

const keyFor = (owner: string | null): string => (owner ? `${KEY}:${owner}` : KEY);

export function loadDeviceReasons(owner: string | null): TradeReason[] {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(keyFor(owner)) ?? '[]') as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (r): r is TradeReason => !!r && typeof r.tradeLogId === 'string' && typeof r.reason === 'string' && typeof r.createdAt === 'string',
    );
  } catch {
    return [];
  }
}

/** Save (or, with null, remove) one reason. False when the browser would not store it. */
export function saveDeviceReason(owner: string | null, tradeLogId: string, reason: TradeReason | null): boolean {
  try {
    const next = loadDeviceReasons(owner).filter((r) => r.tradeLogId !== tradeLogId);
    if (reason) next.push(reason);
    window.localStorage.setItem(keyFor(owner), JSON.stringify(next));
    return true;
  } catch {
    return false;
  }
}
