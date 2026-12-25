/**
 * "Dividends coming" (portfolio-v3.html): when the holdings are next due to go ex-dividend, and about how much each
 * pays. An estimate, and it says so: last year's dates and amounts a share, a year on, times the shares held now.
 * A date the source already carries is used in place of the estimate for the same payment. Pure; `DatesLine` draws it.
 */
import type { ChartKey, DateDot, SeriesSlot } from '@/components/ScreenKitCharts';
import { formatWholeCurrency } from '@/lib/format';
import { localDayIso } from '@/lib/local-day';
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

/** What one share is due over the window, soonest first. */
function dueOn(actions: ActionsBySymbol, symbol: string, today: string, now: Date): Due[] {
  const { upcoming, recent } = yearOfDividends(actions[symbol], symbol, now);
  const paid = recent.map((dividend) => dividend.exDate).sort();
  const gaps = paid.slice(1).map((day, place) => apart(day, paid[place]!)).filter((gap) => gap > 0);
  const near = Math.min(SAME_PAYMENT, ...gaps.map((gap) => gap / 2));
  const known = upcoming.map((dividend): Due => ({ day: dividend.exDate, amount: dividend.amount, known: true }));
  const estimated = recent
    .map((dividend): Due => ({ day: plus(dividend.exDate, YEAR_ON), amount: dividend.amount, known: false }))
    // This year's is already dated, or has already gone: it is not still to come as well.
    .filter(({ day }) => !known.some((due) => apart(due.day, day) <= near) && !paid.some((gone) => apart(gone, day) <= near));
  const last = plus(today, AHEAD_DAYS);
  return [...known, ...estimated].filter(({ day }) => day > today && day <= last).sort((a, b) => a.day.localeCompare(b.day));
}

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

export function dividendsComing({ holdings, actions, currencies, into, slotOf, now = new Date() }: DividendsComingInput): DividendsComing {
  const start = localDayIso(now, EX_DATE_ZONE);
  const place = (day: string) => (at(day) - at(start)) / (AHEAD_DAYS * DAY_MS);
  const totals = new Map<string, number>();
  const unread: string[] = [];
  const unclear: string[] = [];
  const noRate: string[] = [];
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
    const due = dueOn(actions, symbol, start, now);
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
    const about = due.every((each) => each.known) ? '' : 'about ';
    for (const { day } of due) dots.push({ name: symbol, at: place(day), slot: slotOf(symbol) });
    keys.push({ name: symbol, slot: slotOf(symbol), first: due[0]!.day, value: `${listed(due.map(({ day }) => shortDay(day)))}, ${about}${formatWholeCurrency(money, currency)}${due.length > 1 ? ' in all' : ''}` });
  }

  const out = (names: string[], why: string) => (names.length === 0 ? [] : [`${names.length > NAMED ? `${names.length} holdings` : names.join(', ')}: ${why}.`]);
  const notes = [...out(unread, 'dividends not read'), ...out(unclear, 'amount not known'), ...out(noRate, 'no exchange rate')];
  if (keys.length === 0) {
    // Nothing is promised of holdings that could not be read.
    const none = notes.length ? 'None found in the next three months.'
      : pays ? 'None due in the next three months, going by the last year.'
      : 'None of your holdings paid a dividend in the last year.';
    return { words: [none], dots: [], ticks: [], keys: [], label: '', notes };
  }

  keys.sort((a, b) => a.first.localeCompare(b.first));
  const sums = listed([...totals].map(([currency, money]) => formatWholeCurrency(money, currency)));
  const firsts = [1, 2, 3, 4].map((month) => new Date(Date.UTC(Number(start.slice(0, 4)), Number(start.slice(5, 7)) - 1 + month, 1)).toISOString().slice(0, 10));
  return {
    words: [
      `${estimates ? 'About ' : ''}${sums} in the next three months${estimates ? ", from last year's dates and amounts" : ''}.`,
      'Each date is the ex-dividend date, and the money comes later.',
    ],
    dots,
    ticks: firsts.map((day) => ({ text: shortDay(day).split(' ')[1]!, at: place(day) })).filter((tick) => tick.at <= 1),
    keys: keys.map(({ name, slot, value }) => ({ name, slot, value })),
    label: `Dividends in the next three months: ${keys.map(({ name, value }) => `${name} ${value}`).join('; ')}`,
    notes,
  };
}
