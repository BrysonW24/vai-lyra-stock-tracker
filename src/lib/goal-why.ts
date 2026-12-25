import { addDays, addMonths, monthsBetween, pathValueOn, standingOn } from '@/lib/goal';
import type { HeldLot } from '@/lib/goal-backwards';
import { closeOn, type CloseSeries } from '@/lib/goal-colour';
import { depositToAsk, dueDay, type DepositMonth } from '@/lib/goal-deposits';
import type { SavedGoal } from '@/lib/goal-input';
import { longDay, monthName, shortDay } from '@/lib/goal-monthly';
import { currencyOf } from '@/lib/portfolio-totals';
import type { PortfolioHolding } from '@/types/scanner';

/**
 * Why a reader is ahead of or behind their own path (goal-why-b-v3.html). Pure: no clock, no reads.
 *
 * The path assumes two things since the day it started: a monthly amount added, and growth on the rest. What happened
 * is set beside each one, and the parts add up to the gap exactly:
 *   gap = (added - what the path has added) + (what the shares did - what the path has growing) + everything else
 * "Everything else" is what neither of the two explains: cash changed by hand, a dividend, a moved exchange rate, or a
 * starting amount typed a little wrong. It is worked out as what is left and said as its own line with no cause named, so
 * it is never passed off as the shares' doing.
 * The market is set beside the shares. Nothing here says it caused anything.
 */

/** "23 Jun", with its year when that is not this year. */
export const dayWords = (day: string, today: string): string => (day.slice(0, 4) === today.slice(0, 4) ? shortDay(day) : longDay(day));

export interface PathNow {
  status: 'ahead' | 'behind' | 'on_path';
  /** The day the path starts from, and in words. */
  startDate: string;
  from: string;
  currency: string;
  /** What they have today, and where the path is today. */
  total: number;
  expected: number;
  /** Both since the path's start. */
  since: number;
  pathSince: number;
  /** Above zero is ahead. */
  gap: number;
  /** The path starts today, so there is nothing to compare yet. */
  firstDay: boolean;
  /** The day of the first look, a month after the path starts. */
  firstLook: string;
}

/** Where they stand on their path today, or null where there is no path to stand on: no date, reached, or the date has passed. */
export function pathNow(goal: SavedGoal, today: string, total: number): PathNow | null {
  const { status, expected, difference } = standingOn(goal, today, total);
  if (expected === null || difference === null || (status !== 'ahead' && status !== 'behind' && status !== 'on_path')) return null;
  return {
    status, startDate: goal.startDate, from: dayWords(goal.startDate, today), currency: goal.currency, total, expected,
    since: total - goal.startAmount, pathSince: expected - goal.startAmount, gap: difference,
    firstDay: goal.startDate >= today, firstLook: addMonths(goal.startDate, 1) ?? goal.startDate,
  };
}

/** The page's name, and the row's that opens it. */
export const whyTitle = (path: Pick<PathNow, 'status' | 'firstDay'>): string =>
  path.firstDay ? 'Why you are ahead or behind' : path.status === 'ahead' ? 'Why you are ahead' : path.status === 'behind' ? 'Why you are behind' : 'You are on your path';

/**
 * The full width of a track with a mark on it, as drawn: the furthest mark sits six tenths along, so being ahead has
 * room to show, and a fill that goes further still stops short of the end.
 */
export function barScale(happened: readonly number[], assumed: readonly number[]): number {
  return Math.max(...assumed.map((value) => value / 0.6), ...happened.map((value) => value / 0.92), 0) || 1;
}

export interface Added {
  /** What they told Lyra they added since the path started. */
  said: number;
  /** What the path has added by today: the monthly amount for each whole month. */
  assumed: number;
  /** Months asked about and not answered, newest first, with the amount asked about. They are not in `said`. */
  unanswered: { month: string; amount: number }[];
  /** An unanswered month still up as this visit's question on Your goal, not yet in the list there. */
  asking: boolean;
  /** Months whose day passed and that Lyra never asked about: it asks one question, not three. */
  neverAsked: number;
}

/** Whether the path runs from an answer that started it again (`restartDay`: that day, or the day before) and not from the day the goal was set. */
export const pathRestarted = (goal: Pick<SavedGoal, 'startDate'>, months: readonly DepositMonth[] | null): boolean =>
  (months ?? []).some(({ pathStartOn, answeredOn }) => pathStartOn !== undefined && answeredOn !== null && (goal.startDate === answeredOn || goal.startDate === addDays(answeredOn, -1)));

/** Under the page's name: the day the path is counted from. */
export function sinceWords(path: Pick<PathNow, 'firstDay' | 'startDate'>, restarted: boolean): string {
  if (path.firstDay) return restarted ? 'Your path starts again today' : 'Your goal starts today';
  return `Since ${restarted ? 'your path started again' : 'you set it'}, ${longDay(path.startDate)}`;
}

/** What was added against what the path assumed. A month in another currency than the goal is not counted: nothing says what it was worth. */
export function addedSince(goal: SavedGoal, months: readonly DepositMonth[], today: string): Added {
  const kept = months.filter((month) => month.dueOn > goal.startDate && month.dueOn <= today && month.currency === goal.currency);
  const ask = depositToAsk(goal, months, today);
  let neverAsked = 0;
  if (goal.monthlyAddition > 0) {
    for (let month = `${goal.startDate.slice(0, 7)}-01`; dueDay(month, goal.additionDay) < today; month = addMonths(month, 1)!) {
      if (dueDay(month, goal.additionDay) > goal.startDate && month !== ask?.month && !months.some((said) => said.month === month)) neverAsked += 1;
    }
  }
  return {
    said: kept.reduce((sum, month) => sum + (month.answer === 'added' ? (month.addedAmount ?? month.agreedAmount) : 0), 0),
    assumed: goal.monthlyAddition * Math.floor(monthsBetween(goal.startDate, today)),
    unanswered: [...(ask ? [{ month: ask.month, amount: ask.amount }] : []), ...kept.filter((month) => month.answer === null).map((month) => ({ month: month.month, amount: month.agreedAmount }))].sort((a, b) => b.month.localeCompare(a.month)),
    asking: ask !== null,
    neverAsked,
  };
}

/** What the path assumes by the first look, a month in: one monthly amount, and the growth beside it. */
export function firstLookOf(goal: SavedGoal, path: Pick<PathNow, 'firstLook'>): { added: number; grew: number } {
  const by = pathValueOn(goal, path.firstLook) ?? goal.startAmount;
  return { added: goal.monthlyAddition, grew: by - goal.startAmount - goal.monthlyAddition };
}

/** A purchase logged since the path started. */
export interface LoggedBuy {
  symbol: string;
  currency: string;
  day: string;
  shares: number;
  price: number;
}

/** Shares held or sold since the path started, with what one is worth today or went for. */
interface WhyLot extends HeldLot {
  now: number | null;
}

export type WhyMissing = 'first price' | 'price' | 'closes' | 'buy date' | 'cost' | 'currency rate' | 'split' | 'sale' | 'shares';
/** The first share that stops the reason being worked out. `shares` names none: the read of them failed. */
export interface WhyUnread {
  symbol: string | null;
  missing: WhyMissing;
}
export interface ShareMove {
  symbol: string;
  /** In the goal's currency, at today's exchange rate. */
  change: number;
  /** The last of it was sold on this day. Null: still held. */
  soldOn: string | null;
}
export interface SharesMoved {
  /** What the shares did since the path started, all together. */
  moved: number;
  /** That as a percent of what they were worth at the start, or cost when bought since. Null with no shares. */
  pct: number | null;
  /** The most added first. */
  shares: ShareMove[];
}
export type SharesSince = SharesMoved | { unread: WhyUnread };

const TINY = 1e-6;
/** A holding that can be in the total: held, and still covered. */
const inTotal = (holding: PortfolioHolding) => holding.quantity > 0 && !holding.retired;
/** The shares whose past closes the page needs. */
export const whySymbols = (holdings: readonly PortfolioHolding[], sold: readonly HeldLot[]): string[] => [...new Set([...holdings.filter(inTotal), ...sold].map(({ symbol }) => symbol))];

/**
 * A holding keeps one day and one average price, so a share bought more of since then would all count from the first
 * day. The purchases logged since are taken out as shares of their own, each from the price paid. Only where they
 * can be told apart: one holding of that share, no split since, and no more logged than is held.
 */
function lotsOf(holding: PortfolioHolding, holdings: readonly PortfolioHolding[], buys: readonly LoggedBuy[], startDate: string): WhyLot[] {
  const whole: WhyLot = {
    symbol: holding.symbol, currency: currencyOf(holding), quantity: holding.quantity, boughtPrice: holding.averagePrice,
    boughtOn: holding.purchaseDate ? holding.purchaseDate.slice(0, 10) : null, now: Number.isFinite(holding.currentPrice) ? holding.currentPrice : null,
  };
  if (whole.boughtOn === null || whole.boughtOn > startDate || holding.splitNote || holdings.filter((other) => other.symbol === holding.symbol).length > 1) return [whole];
  const since = buys.filter((buy) => buy.symbol === whole.symbol && buy.currency === whole.currency && buy.day > startDate && buy.shares > 0 && buy.price > 0);
  const left = whole.quantity - since.reduce((sum, buy) => sum + buy.shares, 0);
  if (left < -TINY) return [whole];
  return [...(left > TINY ? [{ ...whole, quantity: left }] : []), ...since.map((buy) => ({ ...whole, quantity: buy.shares, boughtPrice: buy.price, boughtOn: buy.day }))];
}

/**
 * What each share did since the path started, read as goal-backwards.ts reads a month: from its close on that day, or
 * from what was paid when it was bought since, to today's price, or to what it was sold for. One rate a currency at
 * both ends, so a moved exchange rate is not the share's doing. A share that cannot be read stops the sum and is named.
 */
export function sharesSince({ holdings, sold, buys, closes, rate, startDate }: {
  holdings: readonly PortfolioHolding[];
  /** Shares sold since the path started (`colourSales`). */
  sold: readonly HeldLot[];
  buys: readonly LoggedBuy[];
  /** Past daily closes by ticker. Null: they did not load. */
  closes: Record<string, CloseSeries | null | undefined>;
  rate: (currency: string) => number | null;
  startDate: string;
}): SharesSince {
  const held = holdings.filter(inTotal);
  const unread = (symbol: string, missing: WhyMissing): SharesSince => ({ unread: { symbol, missing } });
  const unclear = held.find((holding) => holding.splitUnclear || holding.splitCheck);
  if (unclear) return unread(unclear.symbol, 'split');
  const lots: WhyLot[] = [...held.flatMap((holding) => lotsOf(holding, held, buys, startDate)), ...sold.map((lot) => ({ ...lot, now: lot.soldPrice ?? null }))];
  let moved = 0;
  let basis = 0;
  const bySymbol = new Map<string, ShareMove>();
  for (const lot of lots) {
    if (lot.soldOn && lot.soldOn <= startDate) continue;
    if (!lot.boughtOn) return unread(lot.symbol, 'buy date');
    if (lot.now === null || !(lot.now >= 0)) return unread(lot.symbol, 'price');
    const since = lot.boughtOn > startDate;
    if (since && !(lot.boughtPrice > 0)) return unread(lot.symbol, 'cost');
    if (!since && !closes[lot.symbol]) return unread(lot.symbol, 'closes');
    const from = since ? lot.boughtPrice : closeOn(closes[lot.symbol], startDate);
    if (from === null) return unread(lot.symbol, 'first price');
    const into = rate(lot.currency);
    if (into === null || !(into > 0)) return unread(lot.symbol, 'currency rate');
    const change = (lot.now - from) * lot.quantity * into;
    moved += change;
    basis += from * lot.quantity * into;
    const share = bySymbol.get(lot.symbol);
    const soldOn = lot.soldOn ?? null;
    if (!share) bySymbol.set(lot.symbol, { symbol: lot.symbol, change, soldOn });
    else {
      share.change += change;
      share.soldOn = share.soldOn === null || soldOn === null ? null : share.soldOn > soldOn ? share.soldOn : soldOn;
    }
  }
  return { moved, pct: basis > 0 ? (moved / basis) * 100 : null, shares: [...bySymbol.values()].sort((a, b) => b.change - a.change) };
}

export interface IndexMove {
  name: string;
  /** Percent over the same days, dividends left out. Null: not read. */
  pct: number | null;
  /** The day its latest figure is from (YYYY-MM-DD). Only with a percent. */
  day?: string;
  /** That day was still trading when it was read. */
  open?: boolean;
}

/** How far an index moved over the same days, from its close on the first to its latest. */
export function indexMove(name: string, series: CloseSeries | null, startDate: string, today: string): IndexMove {
  const [from, to] = [closeOn(series, startDate), closeOn(series, today)];
  const day = series?.dates.filter((date) => date <= today).at(-1);
  if (from === null || to === null || !series || !day) return { name, pct: null };
  return { name, pct: (to / from - 1) * 100, day, open: series.lastDayFinished === false && day === series.dates.at(-1) };
}

const tenths = (pct: number) => Math.round(pct * 10) / 10;

/** The shares beside the market in one plain line, only where every index says the same. Compared as printed, to a tenth. */
export function marketLine(yours: number | null, indexes: readonly IndexMove[]): string | null {
  const read = indexes.flatMap(({ pct }) => (pct === null ? [] : [tenths(pct)]));
  if (yours === null || read.length === 0 || read.length < indexes.length) return null;
  const own = tenths(yours);
  const rose = read.every((pct) => pct > 0);
  const fell = read.every((pct) => pct < 0);
  if (own < 0 && rose) return 'The market rose while your shares fell.';
  if (own > 0 && fell) return 'Your shares rose while the market fell.';
  const more = read.every((pct) => pct > own);
  const less = read.every((pct) => pct < own);
  if (own > 0 && rose) return more ? 'The market rose more than your shares did.' : less ? 'Your shares rose more than the market did.' : null;
  if (own < 0 && fell) return more ? 'The market fell less than your shares did.' : less ? 'Your shares fell less than the market did.' : null;
  return null;
}

const COUNTS = ['', '', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
/** "The same six months" when it is within three days or so of whole months, else the day it runs from. */
export function sameSpan(startDate: string, today: string): string {
  const passed = monthsBetween(startDate, today);
  const months = Math.round(passed);
  if (months < 1 || Math.abs(passed - months) > 0.1) return `The market since ${dayWords(startDate, today)}`;
  return months === 1 ? 'The same month' : `The same ${COUNTS[months] ?? months} months`;
}

/** The whole answer, ready to draw. */
export interface GoalWhy {
  path: PathNow;
  today: string;
  /** Null: their months did not load. */
  added: Added | null;
  shares: SharesSince;
  indexes: IndexMove[];
  /** The path's growth, in money and as a percent of where it started. */
  pathGrew: number;
  pathPct: number | null;
  /** What neither the monthly amounts nor the shares explain. Null when either was not read. */
  rest: number | null;
}

export function goalWhy({ goal, path, months, shares, indexes, today }: { goal: SavedGoal; path: PathNow; months: readonly DepositMonth[] | null; shares: SharesSince; indexes: IndexMove[]; today: string }): GoalWhy {
  // Someone who adds nothing each month has no months to miss, as on Your goal.
  const said = months ?? (goal.monthlyAddition > 0 ? null : []);
  const added = said ? addedSince(goal, said, today) : null;
  const assumed = goal.monthlyAddition * Math.floor(monthsBetween(goal.startDate, today));
  const pathGrew = path.pathSince - assumed;
  return {
    path, today, added, shares, indexes, pathGrew,
    pathPct: goal.startAmount > 0 ? (pathGrew / goal.startAmount) * 100 : null,
    rest: added && !('unread' in shares) ? path.since - added.said - shares.moved : null,
  };
}

/** Why the reason cannot be worked out, naming the share, and where it can be put right if it can. */
export function unreadWords({ symbol, missing }: WhyUnread, from: string): { headline: string; lines: string[]; link?: { label: string; href: string } } {
  const words: Record<WhyMissing, string> = {
    'first price': `${symbol} has no price for ${from}.`,
    price: `${symbol} has no price today.`,
    closes: `Past prices for ${symbol} did not load.`,
    'buy date': `${symbol} has no buy date.`,
    cost: `${symbol} has no price paid saved.`,
    'currency rate': `${symbol} is in a currency Lyra has no rate for today.`,
    split: `${symbol} has a share split Lyra could not read.`,
    sale: `${symbol} was sold since ${from}, and Lyra cannot count that sale.`,
    shares: 'Your shares since then did not load.',
  };
  const link = missing === 'buy date' ? { label: 'Add the date', href: '/holdings' } : missing === 'cost' ? { label: 'Add the price', href: '/holdings' } : undefined;
  return { headline: words[missing], lines: [`So the reason cannot be worked out ${link ? 'yet' : 'today'}.`], ...(link ? { link } : {}) };
}

/** "December is not answered", or how many are. */
export const unansweredName = (unanswered: Added['unanswered']): string => (unanswered.length === 1 ? `${monthName(unanswered[0]!.month)} is not answered` : `${unanswered.length} months are not answered`);
