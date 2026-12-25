import { formatWholeCurrency } from '@/lib/format';
import { DEPOSIT_ANSWERS, NOT_ANSWERED, depositQuestion, depositToAsk, doubledMonth, dueDay, nextDeposit, ordinal, type DepositAnswer, type DepositDue, type DepositMonth } from '@/lib/goal-deposits';
import type { SavedGoal } from '@/lib/goal-input';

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
}

/** Null when they add nothing each month: there is then nothing to ask and nothing next. */
export function monthlyNow(goal: SavedGoal, months: readonly DepositMonth[], today: string): MonthlyNow | null {
  if (goal.monthlyAddition <= 0) return null;
  const ask = depositToAsk(goal, months, today);
  return { today, usual: goal.monthlyAddition, additionDay: goal.additionDay, currency: goal.currency, ask: ask && { ...ask, question: depositQuestion(ask.dueOn) }, next: nextDeposit(goal, months, today) };
}

/** "Your A$500 for December". */
export const askLabel = (ask: Pick<DepositDue, 'amount' | 'currency' | 'month'>): string => `Your ${money(ask.amount, ask.currency)} for ${monthName(ask.month)}`;
/** "A$500 on the 23rd of each month". 29 to 31 are the last day of a shorter month. */
export const usualLine = (now: Pick<MonthlyNow, 'usual' | 'currency' | 'additionDay'>): string => `${money(now.usual, now.currency)} on the ${ordinal(now.additionDay)} of each month`;
/** "Next: A$500 on 23 Jan." */
export const nextLine = (next: Pick<DepositDue, 'amount' | 'currency' | 'dueOn'>): string => `Next: ${money(next.amount, next.currency)} on ${shortDay(next.dueOn)}.`;

/** The note that takes the question's place once it is answered. It never says a month was missed. */
export function answeredNote(answer: DepositAnswer, ask: Pick<DepositDue, 'amount' | 'currency' | 'month'>, next: DepositDue | null): { headline: string; lines: string[] } {
  const headline = answer === 'added' ? `${money(ask.amount, ask.currency)} added for ${monthName(ask.month)}` : answer === 'skipped' ? `${monthName(ask.month)} skipped` : 'Double next month';
  return { headline, lines: next ? [nextLine(next)] : [] };
}

/** What the reader said they added that month: the agreed amount, nothing for a skipped or put-off month, and null with no answer. */
export const amountSaid = (kept: DepositMonth): number | null => (kept.answer === null ? null : kept.answer === 'added' ? kept.agreedAmount : 0);
/** "Had to skip the month · car repairs", or "Not answered". */
export const saidWords = (kept: DepositMonth): string => (kept.answer ? `${DEPOSIT_ANSWERS[kept.answer]}${kept.reason ? ` · ${kept.reason}` : ''}` : NOT_ANSWERED);

/** "You added A$2,000, in 3 of 6 months." Months kept in more than one currency are counted and not added up. */
export function saidTotal(months: readonly DepositMonth[]): string | null {
  if (months.length === 0) return null;
  const added = months.filter((kept) => kept.answer === 'added');
  const of = `${added.length} of ${months.length} ${months.length === 1 ? 'month' : 'months'}`;
  const currencies = new Set(added.map((kept) => kept.currency));
  if (currencies.size !== 1) return added.length === 0 ? `You added in ${of}.` : `You added in ${of}, in more than one currency.`;
  return `You added ${money(added.reduce((sum, kept) => sum + kept.agreedAmount, 0), added[0]!.currency)}, in ${of}.`;
}

/** The first line of a month opened from the list: "A$500, due 23 Sep." */
export const dueLine = (kept: DepositMonth): string => `${money(kept.agreedAmount, kept.currency)}, due ${shortDay(kept.dueOn)}.`;

/** The words when an answer could not be kept, as drawn. */
export const ANSWER_NOT_SAVED = { headline: 'Your answer was not saved.', lines: ['Pick it again, or answer later on Your goal.'] } as const;
/** The words when the months could not be read, as drawn. */
export const MONTHS_NOT_LOADED = { headline: 'Your months did not load.', lines: ['Nothing is shown in their place.'] } as const;
/** A month Lyra is asking about now, as it is listed before its row is kept: not answered. */
export const askedMonth = (ask: DepositDue, today: string): DepositMonth => ({ month: ask.month, agreedAmount: ask.amount, currency: ask.currency, dueOn: ask.dueOn, askedOn: today, answer: null, reason: null, answeredOn: null });

/** The latest month Lyra asked about. Clearing keeps it, as not answered, so the question does not come back. */
export const latestMonth = <Kept extends Pick<DepositMonth, 'month'>>(months: readonly Kept[]): Kept | null => months.reduce<Kept | null>((latest, kept) => (latest === null || kept.month > latest.month ? kept : latest), null);

/** There is something to clear: an answer, or a month other than the latest. */
export const canClear = (months: readonly DepositMonth[]): boolean => months.length > 1 || months.some((kept) => kept.answer !== null);

/** What "Clear these months?" says before the press: what goes for good, the one month that stays listed, and what stays. */
export function clearWords(months: readonly DepositMonth[], usual: string, /** The month being asked about now, when it is not among them yet. */ asked: Pick<DepositMonth, 'month'> | null = null): { headline: string; lines: string[] } {
  const latest = latestMonth<Pick<DepositMonth, 'month'>>(asked ? [asked, ...months] : months);
  return {
    headline: months.length === 1 ? 'Your answer and your reason go for good.' : `Your answers for all ${months.length} months and your reasons go for good.`,
    lines: [...(latest ? [`${monthName(latest.month)} stays as Not answered, so Lyra does not ask again.`] : []), `Your goal and your ${usual} a month stay.`],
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
    { value: 'added', label: DEPOSIT_ANSWERS.added, second: `${money(kept.agreedAmount, kept.currency)} for ${monthName(kept.month)}` },
    { value: 'double_next', label: DEPOSIT_ANSWERS.double_next, second: doubledLine(kept, now) },
    { value: 'skipped', label: DEPOSIT_ANSWERS.skipped, second: 'You can say why, or not' },
  ];
}
