/**
 * "Dividends coming" (portfolio-v3.html): when the holdings are next due to go ex-dividend, and about how much each
 * pays. An estimate, and it says so: last year's dates and amounts a share, a year on, times the shares held now.
 * A date the source already carries is used in place of the estimate for the same payment. Pure; `DatesLine` draws it.
 */
import type { ChartKey, DateDot, SeriesSlot } from '@/components/ScreenKitCharts';
import { formatWholeCurrency } from '@/lib/format';
import { localDayIso } from '@/lib/local-day';
import type { Dividend } from '@/lib/market/corporate-actions';
import { dayOfWeekWords } from '@/lib/portfolio-first-card';
import { EX_DATE_ZONE, yearOfDividends } from '@/lib/portfolio-figures';
import { uniqueNames } from '@/lib/portfolio-totals';
import type { ActionsBySymbol } from '@/lib/request-holding-actions';
import type { PortfolioHolding } from '@/types/scanner';

const DAY_MS = 86_400_000;
/** Three months. */
const AHEAD_DAYS = 92;
/** 52 weeks on, so a date keeps its weekday. */
const YEAR_ON = 364;
/** Two dates this close are one payment on a moved date, unless the holding pays more often than that. */
const SAME_PAYMENT = 45;
/** Past this many names a sentence gives their count, not a list. */
const NAMED = 3;

const at = (day: string) => Date.parse(`${day}T00:00:00Z`);
const plus = (day: string, days: number) => new Date(at(day) + days * DAY_MS).toISOString().slice(0, 10);
const apart = (a: string, b: string) => Math.abs(at(a) - at(b)) / DAY_MS;
/** "19 Feb" */
const shortDay = (day: string) => dayOfWeekWords(day).split(' ').slice(1).join(' ');
const listed = (words: string[]) => (words.length > 1 ? `${words.slice(0, -1).join(', ')} and ${words.at(-1)}` : (words[0] ?? ''));

interface Due {
  day: string;
  /** A share, in the dividend's own currency. */
  amount: number;
  known: boolean;
}

/** A payment this many times the middle of the others was not one of them. */
const ONE_OFF_TIMES = 3;
/** Fewer other payments than this have no middle to go by. */
const ONE_OFF_OTHERS = 3;
/** Three years of payments, as many as are stored: a half-yearly payer has only two others in one. */
const ONE_OFF_DAYS = 3 * 365;

const middle = (amounts: number[]) => {
  const sorted = [...amounts].sort((a, b) => a - b);
  const half = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[half]! : (sorted[half - 1]! + sorted[half]!) / 2;
};

/** A special: far above the other payments of its three years, with nothing half its size near the same date a year before. */
function isOneOff(payment: Dividend, past: Dividend[]): boolean {
  const others = past.filter((each) => each !== payment && each.exDate >= plus(payment.exDate, -ONE_OFF_DAYS)).map((each) => each.amount);
  if (others.length < ONE_OFF_OTHERS || payment.amount <= ONE_OFF_TIMES * middle(others)) return false;
  const yearBefore = plus(payment.exDate, -YEAR_ON);
  return !past.some((each) => each.amount >= payment.amount / 2 && apart(each.exDate, yearBefore) <= SAME_PAYMENT);
}

/** True when the last date a usual dividend was due, going by the year before it, came and went with none. */
function hasStopped(past: Dividend[], today: string): boolean {
  const lastDue = past
    .filter((each) => !isOneOff(each, past))
    .map((each) => plus(each.exDate, YEAR_ON))
    .filter((day) => day <= plus(today, -SAME_PAYMENT) && day >= plus(today, -365))
    .sort()
    .at(-1);
  return lastDue !== undefined && !past.some((each) => apart(each.exDate, lastDue) <= SAME_PAYMENT);
}

/** What one share is due over the window, soonest first and one a date, with what was left out of the estimate. */
function dueOn(actions: ActionsBySymbol, symbol: string, today: string, now: Date): { due: Due[]; stopped: boolean; oneOff: boolean } {
  const { upcoming } = yearOfDividends(actions[symbol], symbol, now);
  const coming = new Set(upcoming);
  const past = (actions[symbol]?.dividends ?? []).filter((dividend) => !coming.has(dividend));
  // Every payment of the year: the year's figure leaves out an oldest one that has come round again, but for a weekly
  // payer that one is the next date due. One that has come round is dropped below, by its date.
  const recent = past.filter((dividend) => dividend.exDate >= plus(today, -365));
  const oneOffs = new Set(recent.filter((dividend) => isOneOff(dividend, past)));
  const paid = recent.map((dividend) => dividend.exDate).sort();
  // How far apart its usual payments are: a special beside one says nothing of that.
  const usual = recent.filter((dividend) => !oneOffs.has(dividend)).map((dividend) => dividend.exDate).sort();
  const gaps = usual.slice(1).map((day, place) => apart(day, usual[place]!)).filter((gap) => gap > 0);
  const near = Math.min(SAME_PAYMENT, ...gaps.map((gap) => gap / 2));
  const last = plus(today, AHEAD_DAYS);
  const inside = ({ day }: { day: string }) => day > today && day <= last;
  const known = upcoming.map((dividend): Due => ({ day: dividend.exDate, amount: dividend.amount, known: true }));
  const estimated = recent
    .map((dividend) => ({ day: plus(dividend.exDate, YEAR_ON), amount: dividend.amount, known: false, oneOff: oneOffs.has(dividend) }))
    // This year's is already dated, or has already gone: it is not still to come as well.
    .filter((each) => inside(each) && !known.some((due) => apart(due.day, each.day) <= near) && !paid.some((gone) => apart(gone, each.day) <= near));
  const stopped = estimated.length > 0 && hasStopped(past, today);
  const byDay = new Map<string, Due>();
  for (const { day, amount, known: dated } of [...known.filter(inside), ...(stopped ? [] : estimated.filter((each) => !each.oneOff))]) {
    const same = byDay.get(day);
    byDay.set(day, { day, amount: amount + (same?.amount ?? 0), known: dated && (same?.known ?? true) });
  }
  return { due: [...byDay.values()].sort((a, b) => a.day.localeCompare(b.day)), stopped, oneOff: !stopped && estimated.some((each) => each.oneOff) };
}

/** Whole money, with less than one of it never rounded to nothing. */
const wholeMoney = (money: number, currency: string) => (money < 1 ? `under ${formatWholeCurrency(1, currency)}` : formatWholeCurrency(money, currency));
/** Each date up to three; past that, how many there are and the first. */
const datesOf = (due: Due[]) => (due.length > NAMED ? `${due.length} dates from ${shortDay(due[0]!.day)}` : listed(due.map(({ day }) => shortDay(day))));

export interface DividendsComingInput {
  holdings: PortfolioHolding[];
  actions: ActionsBySymbol;
  /** The currencies the total is printed in: one when the day's rate puts the holdings together. */
  currencies: string[];
  into: (amount: number, from: string, to: string) => number | null;
  slotOf: (symbol: string) => SeriesSlot;
  now?: Date;
}

export interface DividendsComing {
  words: string[];
  dots: DateDot[];
  ticks: Array<{ text: string; at: number }>;
  keys: ChartKey[];
  /** The picture in words, for a screen reader. */
  label: string;
  notes: string[];
}

/** What "Dividends coming" always says once it has a date to draw. The card keeps room for these lines while it reads. */
export const COMING_FACTS = ['Each date is the ex-dividend date, and the money comes later.', 'Amounts are before tax.'];

export function dividendsComing({ holdings, actions, currencies, into, slotOf, now = new Date() }: DividendsComingInput): DividendsComing {
  const start = localDayIso(now, EX_DATE_ZONE);
  const place = (day: string) => (at(day) - at(start)) / (AHEAD_DAYS * DAY_MS);
  const totals = new Map<string, number>();
  const unread: string[] = [];
  const unclear: string[] = [];
  const noRate: string[] = [];
  const stoppedNames: string[] = [];
  const oneOffs: string[] = [];
  const dots: DateDot[] = [];
  const keys: Array<{ name: string; slot: SeriesSlot; value: string; first: string }> = [];
  let pays = false;
  let estimates = false;

  for (const symbol of uniqueNames(holdings)) {
    const known = actions[symbol];
    if (!known) {
      unread.push(symbol);
      continue;
    }
    const year = yearOfDividends(known, symbol, now);
    if (year.recent.length + year.upcoming.length === 0) continue;
    pays = true;
    const { due, stopped, oneOff } = dueOn(actions, symbol, start, now);
    if (stopped) stoppedNames.push(symbol);
    if (oneOff) oneOffs.push(symbol);
    if (due.length === 0) continue;
    const lots = holdings.filter((holding) => holding.symbol === symbol);
    const from = known.currency ?? '';
    if (lots.some((lot) => lot.splitCheck || lot.splitUnclear) || !/^[A-Z]{3}$/.test(from)) {
      unclear.push(symbol);
      continue;
    }
    // Two currencies with no rate between them are never added: each dividend stays in its own.
    const currency = currencies.length === 1 ? currencies[0]! : from;
    const shares = lots.reduce((sum, lot) => sum + lot.quantity, 0);
    const money = into(due.reduce((sum, { amount }) => sum + amount, 0) * shares, from, currency);
    if (money === null || !Number.isFinite(money)) {
      noRate.push(symbol);
      continue;
    }
    totals.set(currency, (totals.get(currency) ?? 0) + money);
    if (due.some((each) => !each.known)) estimates = true;
    const about = money < 1 || due.every((each) => each.known) ? '' : 'about ';
    for (const { day } of due) dots.push({ name: symbol, at: place(day), slot: slotOf(symbol) });
    keys.push({ name: symbol, slot: slotOf(symbol), first: due[0]!.day, value: `${datesOf(due)}, ${about}${wholeMoney(money, currency)}${due.length > 1 ? ' in all' : ''}` });
  }

  const out = (names: string[], why: string) => (names.length === 0 ? [] : [`${names.length > NAMED ? `${names.length} holdings` : names.join(', ')}: ${why}.`]);
  const notes = [
    ...out(unread, 'dividends not read'),
    ...out(unclear, 'amount not known'),
    ...out(noRate, 'no exchange rate'),
    ...out(stoppedNames, 'no dividend when one was last due, so none is estimated'),
    ...out(oneOffs, 'a one-off dividend last year is left out'),
  ];
  if (keys.length === 0) {
    // Nothing is promised of holdings that could not be read.
    const none = notes.length ? 'None found in the next three months.'
      : pays ? 'None due in the next three months, going by the last year.'
      : 'None of your holdings paid a dividend in the last year.';
    return { words: [none], dots: [], ticks: [], keys: [], label: '', notes };
  }

  keys.sort((a, b) => a.first.localeCompare(b.first));
  // The larger first, so "About" is never said of an "under".
  const parts = [...totals].sort(([, a], [, b]) => Number(a < 1) - Number(b < 1));
  const sums = listed(parts.map(([currency, money]) => wholeMoney(money, currency)));
  const total = parts[0]![1] < 1 ? sums.replace('under', 'Under') : `${estimates ? 'About ' : ''}${sums}`;
  const firsts = [1, 2, 3, 4].map((month) => new Date(Date.UTC(Number(start.slice(0, 4)), Number(start.slice(5, 7)) - 1 + month, 1)).toISOString().slice(0, 10));
  return {
    words: [
      `${total} in the next three months${estimates ? ", from last year's dates and amounts" : ''}.`,
      ...COMING_FACTS,
    ],
    dots,
    ticks: firsts.map((day) => ({ text: shortDay(day).split(' ')[1]!, at: place(day) })).filter((tick) => tick.at <= 1),
    keys: keys.map(({ name, slot, value }) => ({ name, slot, value })),
    label: `Dividends in the next three months: ${keys.map(({ name, value }) => `${name} ${value}`).join('; ')}`,
    notes,
  };
}
