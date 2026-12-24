/**
 * What a company is worth, and what its price is for each $1 of a year's profit, from its own SEC filings.
 *
 * Profit is the last four quarters' net income, each at the figure its newest filing gives. It is added a second way,
 * from the yearly report and the months since, and when the two are more than 2% apart there is no figure.
 *
 * Two share counts are read:
 * - The newest quarter's diluted average gives the profit a share. It covers the same months as the profit, and is used
 *   only when it accounts for that profit (count x profit a share), so one share class is never taken for the company.
 * - The report's cover page counts every share on a named day. It gives the company's value, and only when it is within
 *   5% of the diluted average. Two counts that differ by more need a filing to explain them, not a guess.
 *
 * A figure that cannot be stood behind is null with its reason. A large one is given as it is.
 *
 * A view reads only what is kept (`keptCompanyValues`). `refreshCompanyValues` asks SEC, for each name at most once a
 * day, and is to run after the page has answered.
 */
import { cacheGet, cacheSet } from '@/lib/cache';
import type { Split } from '@/lib/holding-splits';
import { readActions } from '@/lib/market/corporate-actions';
import { SecRefused, secCikMap, secGetter } from './client';
import { companyNumber, sameCompany } from './identity';
import { days, type CompanyFacts, type FactRow } from './parse';
import { newestPeriodEnd, quarterlyFigures } from './quarters';

export type NoFigure =
  | 'not_read_yet'
  | 'loss'
  | 'foreign_accounts'
  | 'not_with_sec'
  | 'unclear_company'
  | 'restated'
  | 'quarter_missing'
  | 'old_report'
  | 'does_not_add_up'
  | 'shares_not_known'
  | 'share_counts_differ'
  | 'share_classes'
  | 'price_changed';

/** Printed where the figure would be. */
export const NO_FIGURE_WORDS: Record<NoFigure, string> = {
  not_read_yet: 'Not read yet',
  loss: 'No profit',
  foreign_accounts: 'Files as a foreign company, without the quarterly US reports this needs',
  not_with_sec: 'No US filings',
  unclear_company: 'US filings do not point to one company',
  restated: 'Earlier results restated',
  quarter_missing: 'One of the last four quarters is not known',
  old_report: 'No recent report',
  does_not_add_up: 'The last four quarters do not match the yearly report',
  shares_not_known: 'Number of shares not known',
  share_counts_differ: 'The share counts in its filings differ by more than 5%',
  share_classes: 'More than one kind of share, and the count for this one is not known',
  price_changed: 'Price moved too far since the filings were read, being checked again',
};

export interface Shares {
  count: number;
  /** The day counted, or the last day of the period averaged. */
  date: string;
}

export type Profit = { value: number; from: string; to: string } | { value: null; reason: NoFigure };

export interface CompanyValueReading {
  /** When SEC was read (ISO). */
  readAt: string;
  /** The share price when it was read: far from today's, a split may have come between. */
  price: number;
  profit: Profit;
  /** The average over the newest quarter (or year), shares promised to staff and lenders included. */
  diluted: Shares | null;
  /** The count on the newest report's cover page. */
  cover: Shares | null;
  /** The same year of profit added both ways, when both are known. */
  check?: { quarters: number; yearly: number };
}

type Row = FactRow & { accn?: string };
type Counted = Row & { end: string; val: number; filed: string };

const QUARTER_DAYS = [80, 100] as const;
const YEAR_DAYS = [350, 380] as const;
/** A quarterly report is due every three months or so; past this the newest one is not recent. */
const RECENT_DAYS = 200;
const CALENDAR_DRIFT = 9;
/** The two ways of adding the year may differ by this much, for rounding. */
const SAME_PROFIT = 0.02;
/** The two share counts may differ by this much. */
const SAME_SHARES = 0.05;

const rows = (facts: CompanyFacts, book: string, concept: string, unit: string): Counted[] =>
  (facts.facts?.[book]?.[concept]?.units?.[unit] ?? []).filter((row): row is Counted => typeof row.val === 'number' && Boolean(row.end) && Boolean(row.filed));
const newestFiled = <T extends { filed: string; end: string }>(list: T[]): T | undefined =>
  [...list].sort((a, b) => a.filed.localeCompare(b.filed) || a.end.localeCompare(b.end)).at(-1);
const recent = (day: string, nowMs: number) => days(day, new Date(nowMs).toISOString().slice(0, 10)) <= RECENT_DAYS;

/** Files its accounts as a foreign company (20-F or 40-F): no quarterly US reports, and often another currency. */
function filesAsForeign(facts: CompanyFacts): boolean {
  const all = [['dei', 'EntityCommonStockSharesOutstanding'], ['us-gaap', 'NetIncomeLoss'], ['us-gaap', 'ProfitLoss'], ['ifrs-full', 'ProfitLoss']].flatMap(([book, concept]) =>
    Object.keys(facts.facts?.[book!]?.[concept!]?.units ?? {}).flatMap((unit) => rows(facts, book!, concept!, unit)),
  );
  return /^(20-F|40-F|6-K)/.test(newestFiled(all)?.form ?? '');
}

const apart = (a: number, b: number) => Math.abs(a - b) / Math.max(Math.abs(a), Math.abs(b), Number.EPSILON);

/**
 * The profit of the year to `end` by the yearly report: that year, plus the months since, less the same months a year
 * earlier, each at its newest filed figure. Null when one of them is not filed.
 */
function profitByYearlyReport(facts: CompanyFacts, end: string): number | null {
  for (const concept of ['NetIncomeLoss', 'ProfitLoss']) {
    const spans = new Map<string, Counted[]>();
    for (const row of rows(facts, 'us-gaap', concept, 'USD')) {
      if (row.start && /^10-[KQ]/.test(row.form ?? '') && row.end <= end) spans.set(`${row.start}|${row.end}`, [...(spans.get(`${row.start}|${row.end}`) ?? []), row]);
    }
    const all = [...spans.values()].map((same) => newestFiled(same)!);
    const near = (from: string, to: string, length: number) => Math.abs(days(from, to) - length) <= CALENDAR_DRIFT;
    const year = all.filter((row) => days(row.start!, row.end) >= YEAR_DAYS[0] && days(row.start!, row.end) <= YEAR_DAYS[1]).sort((a, b) => a.end.localeCompare(b.end)).at(-1);
    if (!year) continue;
    if (year.end === end) return year.val;
    const since = all.find((row) => row.end === end && near(year.end, row.start!, 1));
    const before = since && all.find((row) => near(row.start!, since.start!, 365) && near(row.end, since.end, 365));
    if (since && before) return year.val + since.val - before.val;
  }
  return null;
}

/** The last four quarters' net income, each as its newest filing gives it, and the same year by the yearly report. */
export function yearsProfit(facts: CompanyFacts, nowMs: number): { profit: Profit; check?: CompanyValueReading['check'] } {
  const none = (reason: NoFigure) => ({ profit: { value: null, reason } });
  if (filesAsForeign(facts)) return none('foreign_accounts');
  const four = quarterlyFigures(facts).slice(-4);
  const newest = newestPeriodEnd(facts);
  if (newest && !recent(newest, nowMs)) return none('old_report');
  const joined = four.every((quarter, index) => index === 0 || Math.abs(days(four[index - 1]!.periodEnd, quarter.periodStart) - 1) <= 1);
  if (four.length < 4 || !joined || four[3]!.periodEnd !== newest) return none('quarter_missing');
  let value = 0;
  let restated = false;
  for (const { netIncome } of four) {
    if (!netIncome) return none('quarter_missing');
    const latest = netIncome.revisions?.length ? netIncome.revisions.at(-1)!.value : netIncome.value;
    // Restated, and to what is not known: old and new quarters are not added together, only compared.
    if (latest === null) restated = true;
    value += latest ?? netIncome.value;
  }
  const yearly = profitByYearlyReport(facts, newest);
  const check = yearly === null ? undefined : { quarters: value, yearly };
  // With nothing to check it against, or a sum that differs, the year is not known. A restatement too small to part the two is no reason.
  if (yearly === null || apart(value, yearly) > SAME_PROFIT) return { ...none(restated ? 'restated' : 'does_not_add_up'), check };
  return { profit: { value, from: four[0]!.periodStart, to: newest }, check };
}

/** Shares counted before a split, in today's shares. */
const inTodaysShares = (count: number, since: string, splits: Split[]) => splits.reduce((total, split) => (split.date > since ? total * split.factor : total), count);

/** The average for the newest quarter, or for the year when the newest report is the yearly one. */
function dilutedAverage(facts: CompanyFacts, splits: Split[], nowMs: number): Shares | null {
  const spans = rows(facts, 'us-gaap', 'WeightedAverageNumberOfDilutedSharesOutstanding', 'shares').filter((row) => {
    const length = row.start ? days(row.start, row.end) : 0;
    return (length >= QUARTER_DAYS[0] && length <= QUARTER_DAYS[1]) || (length >= YEAR_DAYS[0] && length <= YEAR_DAYS[1]);
  });
  const end = spans.map((row) => row.end).sort().at(-1);
  if (!end || !recent(end, nowMs)) return null;
  // The later start is the shorter span: the quarter before the year.
  const start = spans.filter((row) => row.end === end).map((row) => row.start!).sort().at(-1);
  const same = (row: Counted) => row.start === start && row.end === end;
  const average = newestFiled(spans.filter(same));
  if (!average || average.val <= 0) return null;
  const inReport = (concept: string, unit: string) => rows(facts, 'us-gaap', concept, unit).find((row) => same(row) && row.accn === average.accn)?.val;
  const perShare = inReport('EarningsPerShareDiluted', 'USD/shares');
  const profit = inReport('NetIncomeLoss', 'USD') ?? inReport('ProfitLoss', 'USD');
  if (perShare === undefined || profit === undefined) return null;
  // Profit a share is given to the cent, so half a cent on every share is rounding.
  if (Math.abs(perShare * average.val - profit) > SAME_SHARES * Math.abs(profit) + 0.005 * average.val) return null;
  // A report restates its averages for a split up to the day it is filed.
  return { count: inTodaysShares(average.val, average.filed, splits), date: end };
}

function coverCount(facts: CompanyFacts, splits: Split[], nowMs: number): Shares | null {
  const all = rows(facts, 'dei', 'EntityCommonStockSharesOutstanding', 'shares');
  const newest = newestFiled(all);
  if (!newest || newest.val <= 0 || !recent(newest.end, nowMs)) return null;
  // Two counts in one report are two classes, and which of them make the company is not said.
  if (new Set(all.filter((row) => row.accn === newest.accn).map((row) => row.val)).size > 1) return null;
  // Split between the day counted and the day filed: which side of it the count is on is not known.
  if (splits.some((split) => split.date > newest.end && split.date <= newest.filed)) return null;
  return { count: inTodaysShares(newest.val, newest.end, splits), date: newest.end };
}

export function readingFrom(facts: CompanyFacts, splits: Split[], price: number, nowMs: number): CompanyValueReading {
  return { readAt: new Date(nowMs).toISOString(), price, ...yearsProfit(facts, nowMs), diluted: dilutedAverage(facts, splits, nowMs), cover: coverCount(facts, splits, nowMs) };
}

interface Dated {
  /** When the filings behind it were read (ISO). */
  readAt: string;
}
export type NoValue = { value: null; reason: NoFigure };
/** `from` and `to` are the first and last day of the profit, on a loss too. */
export type ProfitFigure = ({ value: number; reason?: undefined; from: string; to: string } & Dated) | (NoValue & Partial<Dated> & { from?: string; to?: string });
/** US dollars, and the share count it rests on. */
export type ValueFigure = ({ value: number; reason?: undefined; shares: Shares } & Dated) | (NoValue & Partial<Dated>);

const COMPANY_REASONS: ReadonlySet<NoFigure> = new Set(['foreign_accounts', 'not_with_sec', 'unclear_company', 'old_report', 'share_classes']);
/** Prices further apart than this may have a split between them. */
const SAME_PRICE = 1.5;

/** Both figures at today's price. */
export function figuresAt(price: number, reading: CompanyValueReading | null | undefined, nowMs: number): { pricePerDollarOfProfit: ProfitFigure; companyValue: ValueFigure } {
  const both = (reason: NoFigure, readAt?: string) => ({ pricePerDollarOfProfit: { value: null, reason, readAt }, companyValue: { value: null, reason, readAt } });
  if (!reading) return both('not_read_yet');
  const { readAt, profit, diluted, cover } = reading;
  const moved = price / reading.price;
  if (!(moved < SAME_PRICE && moved > 1 / SAME_PRICE)) return both('price_changed', readAt);
  // One reason for both when the company itself is the problem, not its share count.
  const company = profit.value === null && COMPANY_REASONS.has(profit.reason) ? profit.reason : null;
  let companyValue: ValueFigure;
  if (company) companyValue = { value: null, reason: company, readAt };
  else if (!cover || !diluted || !recent(cover.date, nowMs)) companyValue = { value: null, reason: 'shares_not_known', readAt };
  else if (apart(cover.count, diluted.count) > SAME_SHARES) companyValue = { value: null, reason: 'share_counts_differ', readAt };
  else companyValue = { value: price * cover.count, shares: cover, readAt };

  let pricePerDollarOfProfit: ProfitFigure;
  if (profit.value === null) pricePerDollarOfProfit = { value: null, reason: profit.reason, readAt };
  else {
    const { from, to } = profit;
    if (!recent(to, nowMs)) pricePerDollarOfProfit = { value: null, reason: 'old_report', from, to, readAt };
    else if (profit.value <= 0) pricePerDollarOfProfit = { value: null, reason: 'loss', from, to, readAt };
    else if (!diluted) pricePerDollarOfProfit = { value: null, reason: 'shares_not_known', from, to, readAt };
    else pricePerDollarOfProfit = { value: (price * diluted.count) / profit.value, from, to, readAt };
  }
  return { pricePerDollarOfProfit, companyValue };
}

const KEY = 'sec:company-value:v1';
const REFUSED_KEY = 'sec:company-value:refused';
/** The last good reading outlives a long run of failed ones; its own dates say how old it is. */
const KEEP_SECONDS = 120 * 86_400;
const HOUR_MS = 3_600_000;
const FRESH_MS = 24 * HOUR_MS;

interface Kept {
  triedAt: string;
  /** The last try did not get an answer: `reading`, if any, is an older one. */
  failed?: true;
  reading?: CompanyValueReading;
}
type Store = Record<string, Kept>;

/** SEC writes a share class with a dash (BRK-B). A name listed elsewhere (BHP.AX) matches no SEC ticker. */
const spelled = (symbol: string) => symbol.trim().toUpperCase().replace('.', '-');

/** The readings kept, by symbol as given. Never asks SEC. */
export async function keptCompanyValues(symbols: readonly string[]): Promise<Record<string, CompanyValueReading | undefined>> {
  const store = (await cacheGet<Store>(KEY)) ?? {};
  return Object.fromEntries(symbols.map((symbol) => [symbol, store[spelled(symbol)]?.reading]));
}

export interface RefreshOptions {
  nowMs?: number;
  fetchImpl?: typeof fetch;
  /** At most this many names in one go, longest waiting first. */
  most?: number;
  budgetMs?: number;
  spacingMs?: number;
}

/** What the readings hold, in one line for the server's log: how many names have each figure, and every name that does not check. */
export function coverageLine(readings: ReadonlyArray<CompanyValueReading | undefined>, symbols: readonly string[], nowMs: number): string {
  const read = readings.flatMap((reading, index) => (reading ? [{ symbol: symbols[index]!, reading, ...figuresAt(reading.price, reading, nowMs) }] : []));
  const list = (items: string[]) => `${items.length}${items.length ? ` (${items.join(', ')})` : ''}`;
  const millions = (value: number) => (value / 1e6).toFixed(1);
  const disagree = read.flatMap(({ symbol, reading: { check } }) =>
    check && apart(check.quarters, check.yearly) > SAME_PROFIT ? [`${symbol} ${millions(check.quarters)}m by quarters, ${millions(check.yearly)}m by year`] : [],
  );
  const counted = read.filter(({ reading }) => reading.cover);
  const differ = read.flatMap(({ symbol, reading: { cover, diluted } }) =>
    cover && diluted && apart(cover.count, diluted.count) > SAME_SHARES ? [`${symbol} cover ${millions(cover.count)}m ${cover.date}, average ${millions(diluted.count)}m ${diluted.date}`] : [],
  );
  return [
    `SEC company values: ${read.length} of ${symbols.length} names read`,
    `price for $1 of profit ${read.filter((name) => name.pricePerDollarOfProfit.value !== null).length}, no profit ${read.filter((name) => name.pricePerDollarOfProfit.reason === 'loss').length}`,
    `company value ${read.filter((name) => name.companyValue.value !== null).length}`,
    `profit added both ways ${read.filter(({ reading }) => reading.check).length}, disagree ${list(disagree)}`,
    `cover count ${counted.length}, none ${list(read.filter(({ reading }) => !reading.cover).map(({ symbol }) => symbol))}`,
    `cover and average more than 5% apart ${list(differ)}`,
  ].join('; ');
}

let inFlight: Promise<{ read: number; left: number }> | null = null;

/**
 * Reads the names that are due from SEC, one at a time and two a second at most, and keeps what it learns. A read that
 * fails leaves the last good reading in place. A refusal ends it, and SEC is left alone for an hour.
 */
export function refreshCompanyValues(names: ReadonlyArray<{ symbol: string; price: number }>, options: RefreshOptions = {}): Promise<{ read: number; left: number }> {
  inFlight ??= refresh(names, options).finally(() => {
    inFlight = null;
  });
  return inFlight;
}

async function refresh(names: ReadonlyArray<{ symbol: string; price: number }>, { nowMs = Date.now(), fetchImpl = fetch, most = 40, budgetMs = 40_000, spacingMs = 500 }: RefreshOptions) {
  const before = (await cacheGet<Store>(KEY)) ?? {};
  const dueAt = (ticker: string) => {
    const kept = before[ticker];
    return kept ? Date.parse(kept.triedAt) + (kept.failed ? HOUR_MS : FRESH_MS) : 0;
  };
  const due = [...new Map(names.filter(({ price }) => price > 0).map(({ symbol, price }) => [spelled(symbol), price]))]
    .filter(([ticker]) => dueAt(ticker) <= nowMs)
    .sort(([a], [b]) => dueAt(a) - dueAt(b));
  if (!due.length || (await cacheGet<true>(REFUSED_KEY))) return { read: 0, left: due.length };

  const { get, budget } = secGetter({ fetchImpl, spacingMs, budgetMs });
  const learned: Store = {};
  const triedAt = new Date(nowMs).toISOString();
  let read = 0;
  try {
    const numbers = await secCikMap(get);
    if (!numbers) return { read: 0, left: due.length };
    for (const [ticker, price] of due.slice(0, most)) {
      if (budget.aborted) break;
      const none = (reason: NoFigure): Kept => ({ triedAt, reading: { readAt: triedAt, price, profit: { value: null, reason }, diluted: null, cover: null } });
      const failed: Kept = { triedAt, failed: true, reading: before[ticker]?.reading };
      const company = companyNumber(numbers, ticker);
      // A listed class (BRK-B): the report's counts and profit a share can be in the other class's shares.
      if (company.state !== 'one' || ticker.includes('-')) {
        learned[ticker] = none(company.state === 'two' ? 'unclear_company' : company.state === 'none' ? 'not_with_sec' : 'share_classes');
        read += 1;
        continue;
      }
      try {
        const res = await get(`https://data.sec.gov/api/xbrl/companyfacts/CIK${String(company.cik).padStart(10, '0')}.json`);
        if (res.status === 404) learned[ticker] = none('not_with_sec');
        else if (!res.ok) learned[ticker] = failed;
        else {
          const facts = (await res.json()) as CompanyFacts & { cik?: unknown };
          const actions = await readActions(ticker, nowMs, fetchImpl);
          // Without the splits a count from before one would be taken for today's.
          if (!sameCompany(facts, company.cik, ticker)) learned[ticker] = none('unclear_company');
          else if (!actions || actions.splitsKnown === false) learned[ticker] = failed;
          else learned[ticker] = { triedAt, reading: readingFrom(facts, actions.splits, price, nowMs) };
        }
        if (!learned[ticker]!.failed) read += 1;
      } catch (error) {
        if (error instanceof SecRefused) throw error;
        // Cut off by this pass's own budget: not tried, so it is first in the next one.
        if (!budget.aborted) learned[ticker] = failed;
      }
    }
  } catch (error) {
    if (error instanceof SecRefused) await cacheSet(REFUSED_KEY, true, HOUR_MS / 1000);
  }
  // Another server may have kept some names meanwhile: add to what is there now.
  if (Object.keys(learned).length) {
    const store = { ...((await cacheGet<Store>(KEY)) ?? before), ...learned };
    await cacheSet(KEY, store, KEEP_SECONDS);
    console.info(coverageLine(names.map(({ symbol }) => store[spelled(symbol)]?.reading), names.map(({ symbol }) => symbol), nowMs));
  }
  return { read, left: due.length - read };
}
