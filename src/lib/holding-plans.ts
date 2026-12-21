/**
 * A person's own plan for a holding: why they own it, their price level and their review date.
 * Their words, shown back to them. Nothing here is scored or turned into advice.
 *
 * With an account the plans live in `holding_plans` (/api/portfolio/plans). Without one, or while
 * that table does not exist, they stay in this browser - under a key per account, so two people
 * sharing a browser never see each other's.
 */

import { formatCurrency } from '@/lib/format';
import { readLevel, type SplitHistory } from '@/lib/level-splits';

export interface HoldingPlan {
  symbol: string;
  reason: string;
  level: number | null;
  /** The other end of a range, when the person set one (row 359). Absent or null: a single level. */
  levelTo?: number | null;
  /** YYYY-MM-DD */
  reviewDate: string | null;
  /** When the level was set, for reading it across share splits. */
  levelSetAt?: string;
}

export const PLAN_REASON_MAX = 500;

const SYMBOL_RE = /^[A-Z0-9.-]{1,12}$/;
const KEY = 'lyra.holding.plans';

/** A clean plan, or null when the symbol is unusable. An empty plan is kept: see `isBlank`. */
export function normalisePlan(input: unknown): HoldingPlan | null {
  if (!input || typeof input !== 'object') return null;
  const raw = input as Record<string, unknown>;
  const symbol = String(raw.symbol ?? '').toUpperCase().trim();
  if (!SYMBOL_RE.test(symbol)) return null;
  const level = raw.level === null || raw.level === '' || raw.level === undefined ? NaN : Number(raw.level);
  const to = raw.levelTo === null || raw.levelTo === '' || raw.levelTo === undefined ? NaN : Number(raw.levelTo);
  const date = typeof raw.reviewDate === 'string' ? raw.reviewDate : '';
  const setAt = typeof raw.levelSetAt === 'string' && !Number.isNaN(Date.parse(raw.levelSetAt)) ? raw.levelSetAt : null;
  return {
    ...(setAt ? { levelSetAt: setAt } : {}),
    symbol,
    reason: typeof raw.reason === 'string' ? raw.reason.trim().slice(0, PLAN_REASON_MAX) : '',
    level: Number.isFinite(level) && level > 0 ? level : null,
    ...(Number.isFinite(to) && to > 0 && Number.isFinite(level) && level > 0 ? { levelTo: to } : {}),
    reviewDate: /^\d{4}-\d{2}-\d{2}$/.test(date) && !Number.isNaN(Date.parse(date)) && new Date(date).toISOString().startsWith(date) ? date : null,
  };
}

export const isBlank = (plan: HoldingPlan): boolean => !plan.reason && plan.level === null && plan.reviewDate === null && !plan.levelTo;

const keyFor = (owner: string | null): string => (owner ? `${KEY}:${owner}` : KEY);

export function loadDevicePlans(owner: string | null): HoldingPlan[] {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(keyFor(owner)) ?? '[]') as unknown;
    return Array.isArray(parsed) ? parsed.map(normalisePlan).filter((plan): plan is HoldingPlan => plan !== null) : [];
  } catch {
    return [];
  }
}

/** A level that has not changed keeps its date (or its lack of one); a new level is dated now. */
export function datedLevel(plan: HoldingPlan, before: HoldingPlan | undefined): HoldingPlan {
  const { levelSetAt: _carried, ...rest } = plan;
  if (plan.level === null) return rest;
  const levelSetAt = before?.level === plan.level ? before.levelSetAt : new Date().toISOString();
  return levelSetAt ? { ...rest, levelSetAt } : rest;
}

/** Save, or remove when blank. False when the browser would not store it. */
export function saveDevicePlan(owner: string | null, plan: HoldingPlan): boolean {
  try {
    const before = loadDevicePlans(owner);
    const next = before.filter((p) => p.symbol !== plan.symbol);
    if (!isBlank(plan)) next.push(datedLevel(plan, before.find((p) => p.symbol === plan.symbol)));
    window.localStorage.setItem(keyFor(owner), JSON.stringify(next));
    return true;
  } catch {
    return false;
  }
}

/** The plans as the panel last read them, shared with the holdings list. */
export interface PlanRead {
  state: 'loading' | 'ready' | 'unreadable';
  plans: Map<string, HoldingPlan>;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** "15 Jan" for a YYYY-MM-DD day. */
const shortDay = (iso: string) => {
  const [, month, day] = iso.split('-');
  return month && day ? `${Number(day)} ${MONTHS[Number(month) - 1] ?? month}` : iso;
};
/** A level as the row's tag shows it: whole dollars when it is whole ("$430"), cents otherwise. */
export const tagMoney = (value: number, currency = 'USD') =>
  Number.isInteger(value) && /^[A-Z]{3}$/.test(currency) ? value.toLocaleString('en-US', { style: 'currency', currency, maximumFractionDigits: 0 }) : formatCurrency(value, currency);

/**
 * The plan in a few words on a holding's row (the render's "Plan: review 15 Jan"): a review that has
 * come due first, then the level read across share splits, then the review date. The full sentence
 * (planStatus) is in the opened row. Nothing while the plans are read, for a holding with no plan,
 * or while the split check runs.
 */
export function planTag(
  read: PlanRead,
  symbol: string,
  currency: string | undefined,
  todayIso: string,
  history?: SplitHistory,
): { text: string; kind: 'info' | 'caution' } | null {
  if (read.state !== 'ready') return null;
  const plan = read.plans.get(symbol);
  if (!plan) return null;
  if (todayIso && plan.reviewDate && plan.reviewDate <= todayIso) return { text: 'Review due', kind: 'caution' };
  if (plan.level !== null) {
    const split = readLevel(symbol, plan.level, plan.levelSetAt, history, todayIso || undefined);
    if (split.level === null) return split.state === 'loading' ? null : { text: 'Plan: level not checked', kind: 'caution' };
    if (plan.levelTo) {
      const end = readLevel(symbol, plan.levelTo, plan.levelSetAt, history, todayIso || undefined).level ?? plan.levelTo;
      return { text: `Plan: ${tagMoney(Math.min(split.level, end), currency)} to ${tagMoney(Math.max(split.level, end), currency)}`, kind: 'info' };
    }
    return { text: `Plan: level ${tagMoney(split.level, currency)}`, kind: 'info' };
  }
  if (plan.reviewDate) return { text: `Plan: review ${shortDay(plan.reviewDate)}`, kind: 'info' };
  return { text: 'Plan saved', kind: 'info' };
}

/**
 * A saved plan in one line on its opened holding ("Review 15 Jan · Below your level of $110.00"): the
 * review date while it is still ahead, then `status` (planStatus) for the level or a review that is due.
 */
export function planRowWords(plan: HoldingPlan, status: { text: string; due: boolean }): string {
  const review = plan.reviewDate && !status.due ? `Review ${shortDay(plan.reviewDate)}` : null;
  const stands = plan.level !== null || status.due ? status.text : null;
  return [review, stands].filter(Boolean).join(' · ') || 'Plan saved';
}

/**
 * Where a holding stands against the reader's own plan, review first. It reports the two things the
 * plan holds - a date and one price level - and never says what to do about either.
 */
export function planStatus(
  read: PlanRead,
  symbol: string,
  price: number,
  currency: string | undefined,
  todayIso: string,
  history?: SplitHistory,
): { text: string; due: boolean } {
  if (read.state === 'loading') return { text: 'Reading your plan', due: false };
  if (read.state === 'unreadable') return { text: 'Plan data unavailable', due: false };
  const plan = read.plans.get(symbol);
  if (!plan) return { text: 'No plan written yet', due: false };

  const parts: string[] = [];
  const reviewDue = Boolean(todayIso && plan.reviewDate && plan.reviewDate <= todayIso);
  if (reviewDue) parts.push('Review due');
  if (plan.level !== null) {
    const split = readLevel(symbol, plan.level, plan.levelSetAt, history, todayIso || undefined);
    if (split.level === null) {
      parts.push(split.state === 'loading' ? `Your level ${formatCurrency(plan.level, currency)}, checking for share splits` : (split.note as string));
    } else if (plan.levelTo) {
      // A range: both ends are read across share splits the same way, and the card says where the price sits.
      const end = readLevel(symbol, plan.levelTo, plan.levelSetAt, history, todayIso || undefined);
      const low = Math.min(split.level, end.level ?? plan.levelTo);
      const high = Math.max(split.level, end.level ?? plan.levelTo);
      const range = `${formatCurrency(low, currency)} to ${formatCurrency(high, currency)}`;
      if (!Number.isFinite(price)) parts.push(`Your range ${range}, price unavailable`);
      else parts.push(`${price > high ? 'Above' : price < low ? 'Below' : 'Inside'} your range of ${range}`);
    } else {
      const level = formatCurrency(split.level, currency);
      const adjusted = split.state === 'converted' ? ' (adjusted for a share split)' : '';
      if (!Number.isFinite(price)) parts.push(`Your level ${level}${adjusted}, price unavailable`);
      else parts.push(`${price > split.level ? 'Above' : price < split.level ? 'Below' : 'At'} your level of ${level}${adjusted}`);
    }
  }
  if (parts.length === 0) parts.push(plan.reviewDate ? `Review date ${plan.reviewDate}` : 'Plan has no level or review date');
  return { text: parts.join(' · '), due: reviewDue };
}
