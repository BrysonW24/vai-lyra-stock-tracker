/**
 * The rows of "Next for you" on Home: at most three facts Lyra holds about this reader, each with its words, its
 * date, one thing to open and a key that names the fact, so "Not now" hides that fact and not the next one.
 *
 * In this order:
 * 1. A message to the reader failed. The next one would go the same way, so it hides everything else.
 * 2. A line was reached: a price level they saved, the loss line. It has already happened. A holding past the size limit
 *    they set has a card of its own on Home (`pastLimit`), and is a row only on Portfolio (`holdingRows`).
 * 3. A pretend trade's day 5, 20 or 60 result is in. One row, however many are.
 * 4. A date is coming: results for a name they hold or watch, the 12-month tax date. The sooner first.
 * 5. A figure cannot be relied on: an old price, no price, a share count unclear after a split.
 * 6. Something is not set up. It waits, so it comes last.
 *
 * It never says buy or sell. Lyra's score is no reason for a row, so "the setup has broken" and "rising risk",
 * which are both read from the score, are left out. A fact that could not be read gives no row, and then nothing
 * here says that all is quiet: see `quiet`.
 */
import { anniversaryOf, CGT_APPROACH_WINDOW_DAYS, cgtStatusFor } from '@/lib/cgt';
import { formatCurrency } from '@/lib/format';
import { dayInWords, DEFAULT_DAY_ZONE, localDayIso } from '@/lib/local-day';
import { convert, currencyOf, isPriced, onePerName, shareRateDay, sharesOfAll, uniqueNames } from '@/lib/portfolio-totals';
import { priceAsOf } from '@/lib/price-as-of';
import { oneNameLimit } from '@/lib/size-limit';
import { tradeCurrency } from '@/lib/symbols';
import { buildNeedsYou, everyReached, priceDay, type ReachedFact, type TodayInput } from '@/lib/today';
import { clockIn } from '@/lib/timezone';
import type { TestResult } from '@/lib/trading/test-results';
import type { HandOver } from '@/lib/hand-over';
import { tradeCheckHref } from '@/lib/trade-check';
import type { PortfolioHolding } from '@/types/scanner';

/** Home shows this many. */
export const NEXT_ROWS = 3;
/** Results are news for the week they are in. */
export const RESULTS_DAYS = 7;

export interface NextRow {
  /** Names the fact. It changes when the fact does (another level, another date), and not with each day's price. */
  key: string;
  /** The kit's dot: something failed, something to look at, something to set up. */
  kind: 'failed' | 'look' | 'setup';
  text: string;
  detail: string;
  /** The day the fact is from, or the day it falls on (YYYY-MM-DD). Null for something not set up, which has none. */
  date: string | null;
  /** `handsOver`: the name the link passes on through HandsOver, where its address doesn't say it. */
  action: { label: string; href: string; handsOver?: { to: HandOver; symbol: string } };
  /** The keys of the facts a row stands for, when it is more than one. "Not now" puts each away, so none comes back in another row. */
  covers?: string[];
}

export interface NextInput extends TodayInput {
  /**
   * Whose names these are: Lyra's sample, a visitor's own on this device (on a site with accounts), an install that
   * has no accounts, or an account.
   */
  place: 'sample' | 'visitor' | 'solo' | 'account';
  /** An account's own facts, each null when it could not be read: a failed read is never a "no". */
  account?: {
    telegramConnected: boolean | null;
    setupDone: boolean | null;
    /** The newest message to Telegram, when Telegram refused it (messaging/centre lastTelegramFailure). */
    failedMessage: { id: string; at: string } | 'none' | null;
    /** Results of their pretend trades that came in this week, newest first. Left out where they were not asked for. */
    testResults?: TestResult[] | null;
  };
  /** An account's own limits (most in one name, comfort with risk) could not be read. Not the same as none saved: then Lyra's are used, and said to be. */
  limitsUnread?: boolean;
  /** The keys the reader put away with "Not now". */
  putAway?: { has: (key: string) => boolean };
  /** What the page already says in a place of its own, by key or by the kind before its colon, so no row repeats it. They still count against `quiet`. */
  saidElsewhere?: ReadonlySet<string>;
}

export interface NextRows {
  rows: NextRow[];
  /** Rows that are true as well and did not fit. */
  more: number;
  /** Rows the reader put away that are still true. */
  putAway: number;
  /** True only when every fact here was read, in full, none gave a row and no holding is past the reader's limit. Only then may a screen say nothing needs them. */
  quiet: boolean;
  /** What the figures leave out, so that a limit may have been passed unseen. */
  leftOut?: string;
  /** What was read and what could not be, in the reader's words. */
  checked: string[];
  unread: string[];
  /** Every key that is true now, shown or not: a key put away that is not here any more can be forgotten. */
  keys: string[];
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
const inDays = (days: number) => (days === 0 ? 'today' : days === 1 ? 'tomorrow' : `in ${days} days`);
const openName = (symbol: string) => ({ label: `Open ${symbol}`, href: `/tickers/${symbol}` });
/** Your money, in setup: where the most to hold in one name is chosen. */
export const YOUR_MONEY = '/onboarding?beat=capital&only=1';
const OPEN_PORTFOLIO = { label: 'Open portfolio', href: '/portfolio' };
/** Steps of five points, so a share of the holdings that drifts by one is the same fact, and one that keeps growing is not. */
const step = (value: number) => Math.floor(Math.abs(value) / 5) * 5;

/** The largest first, one row to a name. One with no price has no size to compare, so it is left out. */
export const largestFirst = (holdings: PortfolioHolding[]) => onePerName(holdings).filter(isPriced).sort((a, b) => b.portfolioWeight - a.portfolioWeight);

/** " · rate 24 Dec": the day of the exchange rate behind a size, where two currencies were put together. */
export const rateDay = ({ holdings, fx }: Pick<NextInput, 'holdings' | 'fx'>) => {
  const day = shareRateDay(holdings, fx);
  return day ? ` · rate ${day}` : '';
};

/** A share beside the limit it is past, with as many decimals as show that it is: 38 beside 20, and 25.3 beside 25. */
function shareBeside(value: number, limit: number): string {
  const digits = [0, 1].find((n) => Number(value.toFixed(n)) > limit) ?? 2;
  return value.toFixed(digits);
}

/** One holding past the limit the reader set for one name: what Home's "Past your limit" card draws (goal-limit-home-card-v3.html). */
export interface PastLimit {
  symbol: string;
  /** Its share of the portfolio in percent, and the same share as it is said ("38"). */
  share: number;
  said: string;
  limit: number;
  /** How many points past, as said ("18"). */
  points: string;
  /** The day of the price behind it (YYYY-MM-DD), or null when no dated price is. */
  day: string | null;
  /** The day of the exchange rate behind it, where two currencies were put together. */
  rate: string | null;
  /** Who published that rate and what was done to it. Left out where no rate was used, or it came with no source. */
  rateFrom?: string;
  /** In whole units of one currency, or null when that cannot be worked out: no exchange rate, or no currency chosen to add two up in. */
  money: { held: number; limit: number; past: number; total: number; currency: string } | null;
  /** Names the fact as it stands: "Not now" lasts until the share as said, or the limit, is another. */
  key: string;
  /** Names the holding: "Stop flagging" lasts whatever its share does. */
  stopKey: string;
}

/** The same shares in money. Never drawn where it would not agree with the share beside it. */
function moneyPast(input: NextInput, symbol: string, share: number, limit: number): PastLimit['money'] {
  const priced = input.holdings.filter(isPriced);
  const codes = [...new Set(priced.map(currencyOf))];
  const currency = codes.length === 1 ? codes[0]! : (input.baseCurrency ?? null);
  if (currency === null) return null;
  const worth = priced.map((h) => ({ symbol: h.symbol, value: codes.length === 1 ? h.marketValue : convert(h.marketValue, currencyOf(h), currency, input.fx ?? null) }));
  if (worth.some(({ value }) => value === null)) return null;
  const sum = (rows: typeof worth) => rows.reduce((all, { value }) => all + (value as number), 0);
  const [total, held] = [sum(worth), sum(worth.filter((row) => row.symbol === symbol))];
  if (!(total > 0) || Math.abs((held / total) * 100 - share) > 0.5) return null;
  const [heldWhole, limitWhole] = [Math.round(held), Math.round((total * limit) / 100)];
  // Nothing to say in whole money: the points are said instead.
  if (heldWhole - limitWhole < 1) return null;
  // Taken from the two whole figures beside it, so the three add up.
  return { held: heldWhole, limit: limitWhole, past: heldWhole - limitWhole, total: Math.round(total), currency };
}

/**
 * Every holding past the reader's own limit for one name, the furthest past first. With no limit of their own there is
 * none: Lyra's 20% is nobody's limit. Nor in a portfolio of one name, which is 100% that name by arithmetic (board row
 * 575), nor where the limit or the holdings could not be read.
 */
export function pastLimit(input: NextInput): PastLimit[] {
  const limit = oneNameLimit(input.maxPositionPct);
  if (!limit.own || input.limitsUnread || input.unavailable || input.place === 'sample' || largestFirst(input.holdings).length < 2) return [];
  const rate = shareRateDay(input.holdings, input.fx);
  return everyReached(input)
    .filter((fact) => fact.kind === 'size')
    .sort((a, b) => b.value - a.value)
    .map(({ symbol, value, day }) => {
      const said = shareBeside(value, limit.pct);
      return {
        symbol,
        share: value,
        said,
        limit: limit.pct,
        points: String(Number((Number(said) - limit.pct).toFixed(2))),
        day,
        rate,
        ...(rate && input.fx?.source ? { rateFrom: input.fx.source } : {}),
        money: moneyPast(input, symbol, value, limit.pct),
        key: `limit:${symbol}:${limit.pct}:${said}`,
        stopKey: `limit:${symbol}`,
      };
    })
    // A share past the limit by less than two decimals show is said as the limit itself, so it is not flagged.
    .filter(({ said }) => Number(said) > limit.pct);
}

/** `sizes`: whether a holding past the size limit is a row here. On Home it is a card of its own. */
function reachedRows(input: NextInput, sizes: boolean): NextRow[] {
  const limit = oneNameLimit(input.maxPositionPct);
  // A line the reader may have set, that Lyra could not read, is never replaced by Lyra's own.
  const facts = everyReached(input).filter((fact) => !input.limitsUnread || (fact.kind !== 'loss' && fact.kind !== 'size'));
  // Lyra's own size line is nobody's limit, so it is never said as one: with none saved, only the largest holding is named.
  const sizedAt = rateDay(input);
  const [largest, second] = largestFirst(sharesOfAll(input.holdings, input.fx ?? null) ?? input.holdings);
  const sized = (fact: ReachedFact) => sizes && (limit.own || (fact.symbol === largest?.symbol && second !== undefined));
  const of = (kind: ReachedFact['kind'], sort: (a: ReachedFact, b: ReachedFact) => number) => facts.filter((fact) => fact.kind === kind).sort(sort);
  const on = (fact: ReachedFact) => (fact.day ? ` · ${dayInWords(fact.day)}` : '');
  return [
    // The furthest past its line first.
    ...of('level', (a, b) => a.value / (a.line ?? 1) - b.value / (b.line ?? 1)).map((fact): NextRow => {
      const money = (value: number) => formatCurrency(value, tradeCurrency(fact.symbol));
      return {
        key: `level:${fact.symbol}:${fact.line}`,
        kind: 'look',
        text: `${fact.symbol} is at or below your ${money(fact.line as number)} level`,
        detail: `${money(fact.value)}${fact.day ? ` on ${dayInWords(fact.day)}` : ''}`,
        date: fact.day,
        action: openName(fact.symbol),
      };
    }),
    ...of('loss', (a, b) => a.value - b.value).map((fact): NextRow => ({
      key: `loss:${fact.symbol}:${fact.line}:${step(fact.value)}`,
      kind: 'look',
      text: `${fact.symbol} is ${Math.abs(fact.value).toFixed(1)}% below what you paid`,
      detail: `Past the ${Math.abs(fact.line as number)}% loss line${on(fact)}`,
      date: fact.day,
      action: openName(fact.symbol),
    })),
    ...of('size', (a, b) => b.value - a.value).filter(sized).map((fact): NextRow => {
      const whole = Math.round(fact.value);
      if (!limit.own) {
        const level = second !== undefined && Math.round(second.portfolioWeight) === whole;
        return {
          key: `size:${fact.symbol}:${fact.line}:${step(fact.value)}`,
          kind: 'look',
          text: level ? `${fact.symbol} is one of your largest holdings, ${whole}% of your portfolio` : `Your largest holding is ${fact.symbol}, ${whole}% of your portfolio`,
          detail: `You have not set a limit for one name${on(fact)}${sizedAt}`,
          date: fact.day,
          action: { label: 'Set your own limit', href: YOUR_MONEY },
        };
      }
      return {
        key: `size:${fact.symbol}:${fact.line}:${step(fact.value)}`,
        kind: 'look',
        text: `${fact.symbol} is ${shareBeside(fact.value, limit.pct)}% of your portfolio`,
        detail: `Above your limit of ${limit.pct}% in one name${on(fact)}${sizedAt}`,
        date: fact.day,
        action: { label: 'Open the trade check', href: tradeCheckHref(), handsOver: { to: 'trade-check', symbol: fact.symbol } },
      };
    }),
  ];
}

const signed = (pct: number) => `${pct > 0 ? '+' : ''}${pct.toFixed(1)}%`;

const testKey = ({ id, days }: TestResult): string => `test:${id}:${days}`;

/** One pretend trade against the fund it is measured by, in the words the review page gave it. A loss is worded as a gain is. */
function testRow(result: TestResult): NextRow {
  const { id, symbol, days, day, pct, fundPct, fund } = result;
  const name = fund ?? 'index fund';
  // Taken from the two figures under it, so the three add up.
  const points = fundPct === null ? null : Number((pct - fundPct).toFixed(1));
  const how =
    points === null ? signed(pct)
    : points === 0 ? `level with the ${name}`
    : `${Math.abs(points).toFixed(1)} points ${points > 0 ? 'ahead of' : 'behind'} the ${name}`;
  return {
    key: testKey(result),
    kind: 'look',
    text: `Your ${symbol} test, day ${days}: ${how}`,
    detail: `Pretend money · ${fundPct === null ? `no price for the ${name}` : `test ${signed(pct)}, fund ${signed(fundPct)}`} · ${dayInWords(day)}`,
    date: day,
    action: { label: 'Open this test', href: `/track-record/trade/${encodeURIComponent(id)}` },
  };
}

/**
 * One row, however many came in: three pretend results must not push out a fact about real money. A result put away
 * stays away, so a new one comes without it. When all are put away the row still stands for them, to be counted as such.
 */
function testRows(all: readonly TestResult[], putAway: NextInput['putAway']): NextRow[] {
  const fresh = all.filter((result) => !putAway?.has(testKey(result)));
  const results = fresh.length > 0 ? fresh : all;
  const [newest] = results;
  if (!newest) return [];
  if (results.length === 1) return [testRow(newest)];
  const names = results.slice(0, 3).map(({ symbol, days }) => `${symbol} day ${days}`).join(', ');
  return [{
    key: `test:${results.map(({ id, days }) => `${id}@${days}`).join(',')}`,
    covers: results.map(testKey),
    kind: 'look',
    text: `${results.length} results are in from your pretend trades`,
    detail: `Pretend money · ${names}${results.length > 3 ? ` and ${results.length - 3} more` : ''}`,
    date: newest.day,
    action: { label: 'Open your tests', href: '/track-record#pretend-trades' },
  }];
}

/** Whether the calendar was read. A set with no dates in it at all is not a calendar with nothing on. */
const calendarRead = (input: NextInput) => input.calendarSource === 'live' && !input.calendarUnavailable && input.events.length > 0;

function resultsRows(input: NextInput, today: string): { days: number; row: NextRow }[] {
  if (!calendarRead(input)) return [];
  const held = new Set(input.holdings.map((h) => h.symbol));
  const watched = new Set(input.watchedSymbols);
  const said = new Set<string>();
  return [...input.events]
    .sort((a, b) => a.date.localeCompare(b.date))
    .flatMap((event) => {
      const symbol = event.ticker;
      const days = daysBetween(today, event.date);
      if (event.type !== 'earnings' || !symbol || said.has(symbol) || !(held.has(symbol) || watched.has(symbol)) || !(days >= 0 && days <= RESULTS_DAYS)) return [];
      said.add(symbol);
      return [{
        days,
        row: {
          key: `results:${symbol}:${event.date}`,
          kind: 'look',
          text: `${symbol} reports ${inDays(days)}`,
          detail: `Results on ${dayInWords(event.date)} · ${held.has(symbol) ? 'you hold it' : 'on your watchlist'}`,
          date: event.date,
          action: openName(symbol),
        } satisfies NextRow,
      }];
    });
}

/** The day a holding reaches 12 months, from its first shares, as the trade check gives it: only when every lot has its date. */
function taxRows(input: NextInput, today: string): { days: number; row: NextRow }[] {
  return uniqueNames(input.holdings).flatMap((symbol) => {
    const lots = input.holdings.filter((h) => h.symbol === symbol);
    const bought = [...new Set(lots.map((lot) => lot.purchaseDate?.slice(0, 10) ?? ''))].sort();
    const status = bought[0] ? cgtStatusFor(bought[0], today) : null;
    if (!status || status.daysToAnniversary < 0 || status.daysToAnniversary > CGT_APPROACH_WINDOW_DAYS) return [];
    const day = anniversaryOf(bought[0]);
    return [{
      days: status.daysToAnniversary,
      row: {
        key: `tax:${symbol}:${day}`,
        kind: 'look',
        text: `${symbol}: tax date ${inDays(status.daysToAnniversary)}`,
        detail: `You reach 12 months after ${dayInWords(day)}${bought.length > 1 ? ', for your first shares' : ''}`,
        date: day,
        action: { label: 'Open the trade check', href: tradeCheckHref('sell'), handsOver: { to: 'trade-check', symbol } },
      } satisfies NextRow,
    }];
  });
}

function doubtRows(input: NextInput): NextRow[] {
  const held = onePerName(input.holdings);
  /** One row for a kind of doubt, however many holdings share it: a late price feed is one fact, not ten. */
  const row = (kind: string, holdings: PortfolioHolding[], one: (h: PortfolioHolding) => Pick<NextRow, 'text' | 'detail'>, many: string): NextRow[] => {
    const [first, ...rest] = [...holdings].sort((a, b) => a.symbol.localeCompare(b.symbol));
    if (!first) return [];
    const names = [first, ...rest].map((h) => h.symbol);
    const days = [first, ...rest].flatMap((h) => priceDay(h) ?? []).sort();
    return [{
      key: `${kind}:${[first, ...rest].map((h) => `${h.symbol}@${priceDay(h) ?? ''}`).join(',')}`,
      kind: 'look',
      ...(rest.length === 0 ? one(first) : { text: `${names.length} holdings ${many}`, detail: `${names.slice(0, 3).join(', ')}${names.length > 3 ? ` and ${names.length - 3} more` : ''}` }),
      date: days[0] ?? null,
      action: rest.length === 0 && kind === 'old-price' ? openName(first.symbol) : OPEN_PORTFOLIO,
    }];
  };
  return [
    ...row(
      'old-price',
      // Counted in the exchange's own trading days, so a price over Christmas is not called old.
      held.filter((h) => isPriced(h) && priceDay(h) !== null && priceAsOf(h.priceAsOf, h.symbol, input.now)?.stale),
      (h) => ({ text: `${h.symbol}: the price is from ${dayInWords(priceDay(h) as string)}`, detail: 'Lyra has no newer price' }),
      'have an old price',
    ),
    ...row('split', held.filter((h) => h.splitUnclear), (h) => ({ text: `${h.symbol}: the share count is unclear after a split`, detail: 'It has no value or gain until that is fixed' }), 'have an unclear share count after a split'),
    ...row('no-price', held.filter((h) => !isPriced(h) && !h.splitUnclear), (h) => ({ text: `${h.symbol} has no price`, detail: 'It is left out of your total' }), 'have no price'),
  ];
}

/** The largest holding, when every holding has a share of the whole to be compared by. */
function largest(input: NextInput): PortfolioHolding | null {
  const held = onePerName(input.holdings);
  if (!held.every((h) => isPriced(h) && !h.splitCheck && h.portfolioWeight > 0)) return null;
  return [...held].sort((a, b) => b.portfolioWeight - a.portfolioWeight)[0] ?? null;
}

function setupRows(input: NextInput): NextRow[] {
  const setup = (key: string, text: string, detail: string, label: string, href: string): NextRow => ({ key, kind: 'setup', text, detail, date: null, action: { label, href } });
  const { place, account } = input;
  if (place === 'sample') {
    return [
      setup('sample', 'This is a sample portfolio', 'Nothing here is yours yet', 'Load your file', '/portfolio#import'),
      setup('no-account', 'No account yet', 'A free account keeps what you add', 'Create an account', '/auth/signup'),
    ];
  }
  const rows: NextRow[] = [];
  const held = uniqueNames(input.holdings).length;
  if (place === 'visitor' && !input.unavailable && held > 0) {
    rows.push({ ...setup('device-only', `Your ${plural(held, 'holding')} ${held === 1 ? 'is' : 'are'} on this device only`, 'Clearing this browser removes them', 'Create an account', '/auth/signup'), kind: 'look' });
  }
  if (place === 'account' && account?.setupDone === false) rows.push(setup('setup', 'Your setup questions are unanswered', 'Lyra uses them to set your limits', 'Answer them', '/onboarding'));
  if (place === 'account' && account?.telegramConnected === false) rows.push(setup('telegram', 'Telegram is not connected', 'Your evening read and alerts can come to you there', 'Connect Telegram', '/telegram'));
  if (input.unavailable) return rows;
  if (held === 0) rows.push(setup('nothing-held', 'Nothing you own is added yet', 'Portfolio is empty', 'Load your file', '/portfolio#import'));
  if (input.watchedSymbols.length === 0) rows.push(setup('nothing-watched', 'You are not watching any names yet', 'A watched name shows here when something changes', 'Add a name', '/watchlist#watch-rule'));
  // Only an account is sent alerts, and only on names Lyra scans.
  const top = place === 'account' ? largest(input) : null;
  if (top && top.scanned !== false && !input.watchlist.some((w) => w.symbol === top.symbol && (w.targetBuyZone ?? 0) > 0)) {
    rows.push(setup(`no-level:${top.symbol}`, `No price alert on ${top.symbol}`, 'Your largest holding has no level set', 'Set an alert', '/watchlist#watch-rule'));
  }
  return rows;
}

function failedRow({ id, at }: { id: string; at: string }): NextRow {
  const sent = new Date(at);
  const day = localDayIso(sent);
  return {
    key: `message:${id}`,
    kind: 'failed',
    text: 'A message to you failed',
    detail: `Telegram, ${clockIn(sent, DEFAULT_DAY_ZONE)} ${dayInWords(day)}`,
    date: day,
    action: { label: 'Open messages', href: '/account/messages' },
  };
}

/** What there is to look at in the holdings alone, for Portfolio, in Home's own words: a line passed, then a date coming. */
export function holdingRows(input: Omit<NextInput, 'watchlist' | 'watchedSymbols'>): NextRow[] {
  const held: NextInput = { ...input, watchlist: [], watchedSymbols: [] };
  const today = localDayIso(input.now);
  return [...reachedRows(held, true), ...[...resultsRows(held, today), ...taxRows(held, today)].sort((a, b) => a.days - b.days).map(({ row }) => row)];
}

export function nextRows(input: NextInput): NextRows {
  const { place, account } = input;
  const today = localDayIso(input.now);
  // Lyra's sample names are nobody's, so nothing about them needs the reader.
  const own = place !== 'sample' && !input.unavailable;
  const failed = place === 'account' && account?.failedMessage && account.failedMessage !== 'none' ? account.failedMessage : null;
  const dated = own ? [...resultsRows(input, today), ...taxRows(input, today)].sort((a, b) => a.days - b.days).map(({ row }) => row) : [];
  const all: NextRow[] = [
    ...(failed ? [failedRow(failed)] : []),
    ...(own ? reachedRows(input, false) : []),
    ...(place === 'account' ? testRows(account?.testResults ?? [], input.putAway) : []),
    ...dated,
    ...(own ? doubtRows(input) : []),
    ...setupRows(input),
  ];

  const past = pastLimit(input);
  const here = all.filter((row) => !input.saidElsewhere?.has(row.key) && !input.saidElsewhere?.has(row.key.split(':')[0]!));
  const kept = here.filter((row) => !(row.covers ?? [row.key]).every((key) => input.putAway?.has(key)));
  const facts: [string, boolean][] = [
    ['your holdings', !input.unavailable],
    ['your watchlist', !input.unavailable],
    // An install that keeps no calendar has not failed to read one: it is named in neither list.
    ...(place !== 'solo' || calendarRead(input) || input.calendarUnavailable ? [['the calendar', calendarRead(input)] as [string, boolean]] : []),
    ...(place === 'account'
      ? ([['your limits', !input.limitsUnread], ['your messages', account?.failedMessage != null], ['your Telegram connection', account?.telegramConnected != null], ['your setup answers', account?.setupDone != null]] as [string, boolean][])
      : []),
  ];
  // Named only when it failed: most readers have no pretend trade, and nothing was checked for them.
  if (place === 'account' && account?.testResults === null) facts.push(['your pretend trades', false]);
  const listed = (read: boolean) => (place === 'sample' ? [] : facts.filter(([, was]) => was === read).map(([name]) => name));
  const unread = listed(false);
  // What the figures leave out (a split still being read, two currencies, an undated price): a limit may have been passed unseen.
  const leftOut = own ? buildNeedsYou(input).note : undefined;
  return {
    rows: kept.slice(0, NEXT_ROWS),
    more: Math.max(0, kept.length - NEXT_ROWS),
    putAway: here.length - kept.length,
    quiet: own && all.length === 0 && past.length === 0 && unread.length === 0 && !leftOut,
    ...(leftOut ? { leftOut } : {}),
    checked: listed(true),
    unread,
    keys: [...all, ...past].map(({ key }) => key),
  };
}
