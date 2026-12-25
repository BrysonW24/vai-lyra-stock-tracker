import { z } from 'zod';
import { isDay } from './goal';
import type { SavedGoal } from './goal-input';

/**
 * The amount a person agreed with themselves to add each month (account_goals), and what they said about
 * the months gone by (account_deposits, migration 133). Lyra cannot see a bank account, so it never says
 * an amount was missed: once the day has passed it asks, one time, and keeps the answer. Every day here
 * is a calendar day of the person's own. No clock and no timezone.
 */

export const DEPOSIT_ANSWERS = {
  double_next: 'We’ll double it next month',
  skipped: 'Had to skip the month',
  added: 'I did add it',
} as const;
export type DepositAnswer = keyof typeof DEPOSIT_ANSWERS;
export const NOT_ANSWERED = 'Not answered';
export const MAX_REASON = 200;

/** One month Lyra asked about, as kept. */
export interface DepositMonth {
  /** The month as its first day. */
  month: string;
  agreedAmount: number;
  currency: string;
  dueOn: string;
  askedOn: string;
  answer: DepositAnswer | null;
  reason: string | null;
  answeredOn: string | null;
  /** What they said they added, when it was not the agreed amount (migration 146). Null or left out: the agreed amount. */
  addedAmount?: number | null;
  /** Where their path started before this month's answer started it again (migration 148). Left out: this month did not move the path. */
  pathStartAmount?: number;
  pathStartOn?: string;
}

/** An amount that is or was due: the usual one, or twice it after "We'll double it next month". */
export interface DepositDue {
  month: string;
  dueOn: string;
  amount: number;
  currency: string;
  doubled: boolean;
}

export const DEPOSIT_COLUMNS = 'month, agreed_amount, currency, due_on, asked_on, answer, reason, answered_on';
/** With the amount they gave (migration 146). Until that is applied the select fails, and the months are read without it. */
export const DEPOSIT_COLUMNS_WITH_AMOUNT = `${DEPOSIT_COLUMNS}, added_amount`;
/** With where the path started before (migration 148). Until that is applied the months are read without it, and no path is started again. */
export const DEPOSIT_COLUMNS_WITH_PATH = `${DEPOSIT_COLUMNS_WITH_AMOUNT}, path_start_amount, path_start_on`;
/** Postgres and PostgREST's ways of saying a column is not there. */
export const columnMissing = (code: string | undefined): boolean => code === '42703' || code === 'PGRST204';
export const MAX_DEPOSIT = 2_000_000_000_000;

const answerKind = z.enum(['double_next', 'skipped', 'added']);
const day = z.string().refine(isDay);
const month = day.refine((text) => text.endsWith('-01'));
const stored = z.union([z.number(), z.string().trim().min(1)]).pipe(z.coerce.number().finite().positive());
const Row = z.object({
  month,
  agreed_amount: stored,
  added_amount: stored.nullable().optional(),
  path_start_amount: z.union([z.number(), z.string().trim().min(1)]).pipe(z.coerce.number().finite().min(0)).nullable().optional(),
  path_start_on: day.nullable().optional(),
  currency: z.string().regex(/^[A-Z]{3}$/),
  due_on: day,
  asked_on: day,
  answer: answerKind.nullable(),
  reason: z.string().nullable(),
  answered_on: day.nullable(),
});

/** Stored rows as months, or null when any one of them cannot be read: part of a history is not the history. */
export function monthsFromRows(rows: unknown): DepositMonth[] | null {
  const parsed = z.array(Row).safeParse(rows);
  if (!parsed.success) return null;
  return parsed.data.map((row) => ({
    month: row.month,
    agreedAmount: row.agreed_amount,
    currency: row.currency,
    dueOn: row.due_on,
    askedOn: row.asked_on,
    answer: row.answer,
    reason: row.reason,
    answeredOn: row.answered_on,
    ...(row.added_amount != null ? { addedAmount: row.added_amount } : {}),
    ...(row.path_start_amount != null && row.path_start_on != null ? { pathStartAmount: row.path_start_amount, pathStartOn: row.path_start_on } : {}),
  }));
}

/** What a screen sends when the question has been shown. */
export const AskedInput = z.object({ today: day, month }).strict();
/**
 * What a screen sends with an answer. A reason goes only with a skipped month, and is never required. An amount
 * goes only with "I did add it", when it was not the agreed one: above zero, in whole cents. What they have today
 * goes only with a skipped or doubled month, from the question: it is where their path starts again.
 */
export const AnswerInput = z
  .object({
    today: day,
    month,
    answer: answerKind,
    reason: z.string().trim().max(MAX_REASON).optional(),
    amount: z.number().finite().positive().max(MAX_DEPOSIT).refine((value) => Math.abs(Math.round(value * 100) - value * 100) < 1e-6).optional(),
    amountNow: z.number().finite().min(0).max(MAX_DEPOSIT).optional(),
  })
  .strict()
  .refine((sent) => !sent.reason || sent.answer === 'skipped')
  .refine((sent) => sent.amount === undefined || sent.answer === 'added')
  .refine((sent) => sent.amountNow === undefined || sent.answer !== 'added');

/** The month `count` months after this one, as its first day. */
function monthAfter(from: string, count: number): string {
  const index = Number(from.slice(0, 4)) * 12 + Number(from.slice(5, 7)) - 1 + count;
  return `${String(Math.floor(index / 12)).padStart(4, '0')}-${String((index % 12) + 1).padStart(2, '0')}-01`;
}

/** The day it is due that month: the day they chose, or the last day of a month too short to have it. */
export function dueDay(inMonth: string, additionDay: number): string {
  const last = new Date(Date.UTC(Number(inMonth.slice(0, 4)), Number(inMonth.slice(5, 7)), 0)).getUTCDate();
  return `${inMonth.slice(0, 8)}${String(Math.min(additionDay, last)).padStart(2, '0')}`;
}

/**
 * The one month a "We'll double it next month" is for: the first after the month it answers whose day
 * had not already gone by when they said it. So an old month answered late doubles the next amount still
 * to come, never one that has passed.
 */
export function doubledMonth(kept: Pick<DepositMonth, 'month' | 'answer' | 'answeredOn'>, additionDay: number): string | null {
  if (kept.answer !== 'double_next' || !kept.answeredOn) return null;
  const answeredIn = `${kept.answeredOn.slice(0, 7)}-01`;
  const next = monthAfter(kept.month, 1);
  const first = answeredIn > next ? answeredIn : next;
  return dueDay(first, additionDay) >= kept.answeredOn ? first : monthAfter(first, 1);
}

function due(goal: SavedGoal, months: readonly DepositMonth[], inMonth: string): DepositDue {
  // Twice the usual amount however many times it was said, so doubling never compounds.
  const doubled = months.some((kept) => doubledMonth(kept, goal.additionDay) === inMonth);
  return {
    month: inMonth,
    dueOn: dueDay(inMonth, goal.additionDay),
    amount: goal.monthlyAddition * (doubled ? 2 : 1),
    currency: goal.currency,
    doubled,
  };
}

/**
 * The month to ask about today, or null. Only the latest one whose day has passed, only if it came due
 * after the goal was set, and only if Lyra has not asked about it before. Someone away for three months
 * is asked one question, not three.
 */
export function depositToAsk(goal: SavedGoal, months: readonly DepositMonth[], today: string): DepositDue | null {
  if (goal.monthlyAddition <= 0) return null;
  const thisMonth = `${today.slice(0, 7)}-01`;
  const latest = dueDay(thisMonth, goal.additionDay) < today ? thisMonth : monthAfter(thisMonth, -1);
  if (dueDay(latest, goal.additionDay) <= goal.startDate || months.some((kept) => kept.month === latest)) return null;
  return due(goal, months, latest);
}

/** The next amount still to come, today's included, or null when they add nothing each month. */
export function nextDeposit(goal: SavedGoal, months: readonly DepositMonth[], today: string): DepositDue | null {
  if (goal.monthlyAddition <= 0) return null;
  let inMonth = `${today.slice(0, 7)}-01`;
  // A month already asked about is done, even if they have since moved their day later in it.
  while (dueDay(inMonth, goal.additionDay) < today || dueDay(inMonth, goal.additionDay) <= goal.startDate || months.some((kept) => kept.month === inMonth)) {
    inMonth = monthAfter(inMonth, 1);
  }
  return due(goal, months, inMonth);
}

/** "1st", "22nd", "31st". */
export function ordinal(n: number): string {
  const teen = n % 100 >= 11 && n % 100 <= 13;
  return `${n}${teen ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th')}`;
}

/** The question, in the words agreed for it: a day that has passed, never something they missed. Two lines, for <Sentences>. */
export const depositQuestion = (dueOn: string): [string, string] => [`The ${ordinal(Number(dueOn.slice(8)))} has passed.`, 'Did you add it?'];
