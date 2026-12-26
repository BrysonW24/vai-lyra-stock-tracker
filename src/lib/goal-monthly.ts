import { formatWholeCurrency } from '@/lib/format';
import { addDays, formatRate, readGoal } from '@/lib/goal';
import { DEPOSIT_ANSWERS, NOT_ANSWERED, depositQuestion, depositToAsk, doubledMonth, dueDay, nextDeposit, ordinal, type DepositAnswer, type DepositDue, type DepositMonth } from '@/lib/goal-deposits';
import { GoalPlanInput, type SavedGoal } from '@/lib/goal-input';

/**
 * The words of the monthly amount on a screen (goal-monthly-v3.html): the question in the goal card, the note that
 * takes its place, and the months on Your goal. The rules of what is due and what to ask are goal-deposits.ts; this
 * file only says them. Every day is a calendar day of the reader's own.
 */

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** "December", from a month's first day or any day in it. */
export const monthName = (day: string): string => MONTHS[Number(day.slice(5, 7)) - 1] ?? '';
/** "23 Jan". */
export const shortDay = (day: string): string => `${Number(day.slice(8))} ${monthName(day).slice(0, 3)}`;
const money = (amount: number, currency: string) => formatWholeCurrency(amount, currency);

/** What the goal card and Your goal need to know about the monthly amount today. */
export interface MonthlyNow {
  /** The reader's own calendar day this was worked out for; the route is told the same day. */
  today: string;
  /** The usual amount, the day of the month, and the currency. */
  usual: number;
  additionDay: number;
  currency: string;
  /** The month to ask about, once, or null. */
  ask: (DepositDue & { question: [string, string] }) | null;
  /** The next amount still to come. */
  next: DepositDue | null;
  /** An amount other than the agreed one can be kept (migration 146). */
  differs: boolean;
  /**
   * What they have today, when a skipped or doubled month would start the path again from it. Null when there is no
   * path, what they have is not known or leaves a holding out, or the earlier start could not be kept.
   */
  restart: { amountNow: number } | null;
}

/** Said under the question before an answer is given, wherever one of the answers would move the path. */
export const RESTART_AHEAD = 'After a skipped or doubled month, your path starts again from today’s amount.';

/** "23 Jun 2026". */
export const longDay = (day: string): string => `${shortDay(day)} ${day.slice(0, 4)}`;

/** The goal as it is saved to start its path again: the same goal, from what the reader has today. */
export interface PathRestart {
  plan: Omit<SavedGoal, 'currency'>;
  /** "The path starts again today." and, for an amount goal, what it now needs. */
  lines: string[];
}

/**
 * A skipped or doubled month moves the path: it starts again today from what the reader has, towards the same goal.
 * So a month with nothing added does not read as behind for ever after. It also ends a lead. What the path needs is
 * what the plan would take, never what will happen. Always worked out from the goal as it is saved now, so a target
 * or a date the reader has since changed is never put back.
 */
export function pathRestart(goal: SavedGoal, amountNow: number | null, today: string, months: readonly Pick<DepositMonth, 'month'>[] = []): PathRestart | null {
  if (amountNow === null || !Number.isFinite(amountNow) || amountNow < 0) return null;
  const { currency, ...kept } = goal;
  const plan = { ...kept, startAmount: Math.round(amountNow * 100) / 100, startDate: restartDay(goal, months, today) };
  // A goal the save would refuse, or one with no path, has no path to start again.
  const read = readGoal({ ...plan, currency });
  if (read.yearlyPct === null || !GoalPlanInput.safeParse(plan).success) return null;
  return { plan, lines: ['The path starts again today.', ...(read.status === 'needs' ? [`It needs ${formatRate(read.yearlyPct)} a year.`] : [])] };
}

/**
 * The day the path starts again from: today. On the reader's own day of the month, when that day's amount is still
 * to come, it is the day before, because an amount due on the day a path starts is never asked about, and one they
 * promised to double would be lost.
 */
export function restartDay(goal: Pick<SavedGoal, 'additionDay'>, months: readonly Pick<DepositMonth, 'month'>[], today: string): string {
  const thisMonth = `${today.slice(0, 7)}-01`;
  const dueToday = dueDay(thisMonth, goal.additionDay) === today && !months.some((kept) => kept.month === thisMonth);
  return dueToday ? (addDays(today, -1) ?? today) : today;
}

/** What the sheet of a month says when its answer started the path again: the earlier start, kept, and that it does not move back. */
export function pathBeforeLines(kept: DepositMonth): string[] {
  if (kept.pathStartOn === undefined || kept.pathStartAmount === undefined) return [];
  return ['Your path started again after this answer.', `Before that it started from ${money(kept.pathStartAmount, kept.currency)} on ${longDay(kept.pathStartOn)}.`, 'Changing this answer does not move it back.'];
}

/**
 * For a reader who adds nothing each month now but has months kept from when they did: enough to list what they said
 * and clear it. Nothing is asked, nothing is next, and no answer is changed. A record they could not see or remove
 * would be wrong.
 */
export function monthsKeptOnly(goal: Pick<SavedGoal, 'additionDay' | 'currency'>, today: string): MonthlyNow {
  return { today, usual: 0, additionDay: goal.additionDay, currency: goal.currency, ask: null, next: null, differs: false, restart: null };
}

/**
 * The same for a reader who cleared their goal and still has months kept: the list, to see and clear. The currency is
 * the latest month's own, and no day of the month is shown. Null with no month kept.
 */
export function monthsWithoutGoal(months: readonly Pick<DepositMonth, 'month' | 'currency'>[], today: string): MonthlyNow | null {
  const latest = latestMonth(months);
  return latest ? monthsKeptOnly({ additionDay: 1, currency: latest.currency }, today) : null;
}

/** Null when they add nothing each month: there is then nothing to ask and nothing next. */
export function monthlyNow(goal: SavedGoal, months: readonly DepositMonth[], today: string, { differs = false, keeps = false, amountNow = null }: { differs?: boolean; /** Where a path started before can be kept (migration 148). */ keeps?: boolean; /** What they have today, in the goal's currency, when it is known and leaves nothing out. */ amountNow?: number | null } = {}): MonthlyNow | null {
  if (goal.monthlyAddition <= 0) return null;
  const ask = depositToAsk(goal, months, today);
  return {
    today, usual: goal.monthlyAddition, additionDay: goal.additionDay, currency: goal.currency,
    ask: ask && { ...ask, question: depositQuestion(ask.dueOn) },
    next: nextDeposit(goal, months, today),
    differs,
    restart: keeps && amountNow !== null && pathRestart(goal, amountNow, today, months) ? { amountNow: Math.round(amountNow * 100) / 100 } : null,
  };
}

/** "Your A$500 for December". */
export const askLabel = (ask: Pick<DepositDue, 'amount' | 'currency' | 'month'>): string => `Your ${money(ask.amount, ask.currency)} for ${monthName(ask.month)}`;
/** "A$500 on the 23rd of each month". 29 to 31 are the last day of a shorter month. */
export const usualLine = (now: Pick<MonthlyNow, 'usual' | 'currency' | 'additionDay'>): string => `${money(now.usual, now.currency)} on the ${ordinal(now.additionDay)} of each month`;
/** "Next: A$500 on 23 Jan." */
export const nextLine = (next: Pick<DepositDue, 'amount' | 'currency' | 'dueOn'>): string => `Next: ${money(next.amount, next.currency)} on ${shortDay(next.dueOn)}.`;

/** The note that takes the question's place once it is answered. It never says a month was missed. */
export function answeredNote(answer: DepositAnswer, ask: Pick<DepositDue, 'amount' | 'currency' | 'month'>, next: DepositDue | null, /** After the path has started again: `PathRestart.lines`. */ after: string[] = []): { headline: string; lines: string[] } {
  const headline = answer === 'added' ? `${money(ask.amount, ask.currency)} added for ${monthName(ask.month)}` : answer === 'skipped' ? `${monthName(ask.month)} skipped` : 'Double next month';
  return { headline, lines: [...(next ? [nextLine(next)] : []), ...after] };
}

/** What is typed for a different amount, as an amount above zero in whole cents, or null. Commas and a currency sign are let through. */
export function typedAmount(typed: string): number | null {
  // A comma groups thousands, so three digits follow it. "350,50" is not A$35,050.
  if (/,(?!\d{3}(?:\D|$))/.test(typed)) return null;
  const text = typed.replace(/[\s,]/g, '').replace(/^[A-Za-z]{0,3}\$?/, '');
  if (!/^\d+(\.\d{1,2})?$/.test(text)) return null;
  const amount = Number(text);
  return amount > 0 && amount <= 2_000_000_000_000 ? amount : null;
}

/** What the reader said they added that month: the amount they gave or the agreed one, nothing for a skipped or put-off month, and null with no answer. */
export const amountSaid = (kept: DepositMonth): number | null => (kept.answer === null ? null : kept.answer === 'added' ? (kept.addedAmount ?? kept.agreedAmount) : 0);
/** "Had to skip the month · car repairs", or "Not answered". */
export const saidWords = (kept: DepositMonth): string => (kept.answer ? `${DEPOSIT_ANSWERS[kept.answer]}${kept.reason ? ` · ${kept.reason}` : ''}` : NOT_ANSWERED);

/** "You added A$2,000, in 3 of 6 months." Months kept in more than one currency are counted and not added up. */
export function saidTotal(months: readonly DepositMonth[]): string | null {
  if (months.length === 0) return null;
  const added = months.filter((kept) => kept.answer === 'added');
  const of = `${added.length} of ${months.length} ${months.length === 1 ? 'month' : 'months'}`;
  const currencies = new Set(added.map((kept) => kept.currency));
  if (currencies.size !== 1) return added.length === 0 ? `You added in ${of}.` : `You added in ${of}, in more than one currency.`;
  return `You added ${money(added.reduce((sum, kept) => sum + (kept.addedAmount ?? kept.agreedAmount), 0), added[0]!.currency)}, in ${of}.`;
}

/** The first line of a month opened from the list: "A$500, due 23 Sep." */
export const dueLine = (kept: DepositMonth): string => `${money(kept.agreedAmount, kept.currency)}, due ${shortDay(kept.dueOn)}.`;

/** The words when an answer could not be kept, as drawn. */
export const ANSWER_NOT_SAVED = { headline: 'Your answer was not saved.', lines: ['Pick it again, or answer later on Your goal.'] } as const;
/** The words when the reader's sign-in has ended: picking it again cannot work until they sign in. */
export const ANSWER_SIGNED_OUT = { headline: 'You are signed out.', lines: ['Your answer was not saved.', 'Sign in, then answer again.'] } as const;
/** The words when no answer came back: it may have been kept before the connection went. */
export const ANSWER_UNSURE = { headline: 'No answer came back.', lines: ["Lyra can't tell whether that saved.", 'Check your months before you answer again.'] } as const;
/** The words when the months could not be read, as drawn. */
export const MONTHS_NOT_LOADED = { headline: 'Your months did not load.', lines: ['Nothing is shown in their place.'] } as const;
/** A month Lyra is asking about now, as it is listed before its row is kept: not answered. */
export const askedMonth = (ask: DepositDue, today: string): DepositMonth => ({ month: ask.month, agreedAmount: ask.amount, currency: ask.currency, dueOn: ask.dueOn, askedOn: today, answer: null, reason: null, answeredOn: null });

/** The latest month Lyra asked about. Clearing keeps it, as not answered, so the question does not come back. */
export const latestMonth = <Kept extends Pick<DepositMonth, 'month'>>(months: readonly Kept[]): Kept | null => months.reduce<Kept | null>((latest, kept) => (latest === null || kept.month > latest.month ? kept : latest), null);

/** There is something to clear: an answer, or a month other than the latest. */
export const canClear = (months: readonly DepositMonth[]): boolean => months.length > 1 || months.some((kept) => kept.answer !== null);

/** What "Clear these months?" says before the press: what goes for good, the one month that stays listed, and what stays. */
export function clearWords(months: readonly DepositMonth[], /** Null when they add nothing each month now. */ usual: string | null, /** The month being asked about now, when it is not among them yet. */ asked: Pick<DepositMonth, 'month'> | null = null, /** They cleared their goal: there is none to speak of. */ noGoal = false): { headline: string; lines: string[] } {
  const latest = latestMonth<Pick<DepositMonth, 'month'>>(asked ? [asked, ...months] : months);
  return {
    headline: months.length === 1 ? 'Your answer and your reason go for good.' : `Your answers for all ${months.length} months and your reasons go for good.`,
    lines: [
      ...(latest ? [`${monthName(latest.month)} stays as Not answered, so Lyra does not ask again.`] : []),
      ...(months.some((kept) => kept.pathStartOn) ? ['Where your path started before goes too.'] : []),
      ...(noGoal ? [] : [usual ? `Your goal and your ${usual} a month stay.` : 'Your goal stays.']),
    ],
  };
}

/** Before Lyra has asked about any month: "Nothing asked yet", and when it first will. */
export const nothingAsked = (next: Pick<DepositDue, 'dueOn'> | null): { line: string; second?: string } => ({ line: 'Nothing asked yet', ...(next ? { second: `Lyra asks the day after ${shortDay(next.dueOn)}.` } : {}) });

/**
 * The amount "We'll double it next month" doubles, for a month opened from the list. A month already answered that
 * way keeps the one it doubled when it was said, which may have gone by; picked now, it is the next one to come.
 */
function doubledLine(kept: DepositMonth, now: Pick<MonthlyNow, 'usual' | 'currency' | 'additionDay' | 'today'>): string {
  const said = kept.answer === 'double_next' && kept.answeredOn ? kept : { month: kept.month, answer: 'double_next' as const, answeredOn: now.today };
  const doubled = doubledMonth(said, now.additionDay);
  if (!doubled) return 'Twice your usual amount next month';
  const on = dueDay(doubled, now.additionDay);
  return `${on >= now.today ? 'Next: ' : ''}${money(now.usual * 2, now.currency)} on ${shortDay(on)}`;
}

/** The three answers for a month opened from the list, each with what it would mean. Doubling is twice the usual amount and never more. */
export function answerChoices(kept: DepositMonth, now: Pick<MonthlyNow, 'usual' | 'currency' | 'additionDay' | 'today'>): Array<{ value: DepositAnswer; label: string; second: string }> {
  return [
    { value: 'added', label: DEPOSIT_ANSWERS.added, second: `${money(kept.addedAmount ?? kept.agreedAmount, kept.currency)} for ${monthName(kept.month)}` },
    { value: 'double_next', label: DEPOSIT_ANSWERS.double_next, second: doubledLine(kept, now) },
    { value: 'skipped', label: DEPOSIT_ANSWERS.skipped, second: 'You can say why, or not' },
  ];
}
