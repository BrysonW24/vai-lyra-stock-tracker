/**
 * A fair-value estimate for a US stock: price ranges from three methods, side by side - pure.
 *
 * The method, every assumption and the tests it must pass: lyra-architecture/2026-12-24-fair-value.md. In short:
 * - its own past: price to sales, to profit and to free cash at each of the last five year-ends, the middle half of each;
 * - similar companies: the same three ratios today for companies in the same SEC industry code, the middle half of each;
 * - its cash flow: ten years of free cash and a long-run value, discounted, in a low and a high case.
 *
 * Never one number and never a blend. Where a method does not fit the company it gives a reason and no range. The
 * assumptions are fixed for every company and are not tuned to the answers. Research only: a price below a range is
 * not a reason to buy, and nothing here may say that it is.
 */
import { MAX_AGE_DAYS } from '@/lib/sec/parse';
import { secTicker } from '@/lib/sec/identity';
import { tradeCurrency } from '@/lib/symbols';
import type { AccountsHistory, YearFigures } from '@/lib/sec/history';

export const ASSUMPTIONS = {
  /** Annual reports a company needs before it is set against its own past. */
  minReports: 5,
  /** Usable year-ends a ratio needs, of those five. */
  minYearEnds: 4,
  minPeers: 3,
  /** Peers the table names, nearest by sales. The range uses every usable one. */
  peersNamed: 5,
  /** Years of free cash averaged into the starting figure. */
  startingYears: 3,
  growthYears: 3,
  years: 10,
  longRunGrowth: 0.025,
  high: { growthCap: 0.15, discount: 0.08 },
  low: { growthShare: 0.5, growthCap: 0.08, worstFall: -0.1, discount: 0.11 },
  /** A guard against bad data: a range this far from the price, or this wide, is shown as nothing. */
  farFromPrice: 5,
  widest: 4,
} as const;

export const RATIOS = ['sales', 'profit', 'freeCash'] as const;
export type Ratio = (typeof RATIOS)[number];

/** Why there is no estimate at all. US stocks only: most Australian accounts need paid data, which the founder ruled out on 24 December 2026. */
export type NoEstimate = 'australian' | 'not_us' | 'no_accounts' | 'stale' | 'foreign_report' | 'financial' | 'no_price' | 'share_count' | 'loss' | 'no_free_cash';
/** Why one line has no range. */
export type NoRange = 'little_history' | 'few_usable_years' | 'not_positive' | 'not_in_filing' | 'few_peers' | 'no_industry' | 'not_believable';

export type Place = 'below' | 'inside' | 'above';
export type Line = { state: 'range'; low: number; high: number; place: Place } | { state: 'none'; reason: NoRange };

export interface DailyPrices {
  /** YYYY-MM-DD, oldest first, with splits already taken out of the closes. */
  dates: string[];
  closes: number[];
}

export interface CompanyInput {
  symbol: string;
  name: string;
  /** The SEC's company number: two share classes of one company carry the same one. Null for a company the SEC does not list. */
  cik: number | null;
  /** The SEC's four-digit industry code; null when the SEC records none. Read it before asking: not read is not none. */
  industry: string | null;
  accounts: AccountsHistory | null;
  /** Reaching back at least six years, so the fifth year-end has a price. */
  prices: DailyPrices;
  splits: Array<{ date: string; factor: number }>;
}

export interface CashFlowInputs {
  startingCash: number;
  /** Sales growth a year over the last three years, as a fraction. */
  salesGrowth: number;
  lowGrowth: number;
  highGrowth: number;
  cash: number;
  debt: number;
  shares: number;
}

export interface PeerRow {
  symbol: string;
  name: string;
  periodEnd: string;
  sales: number | null;
  priceTo: Record<Ratio, number | null>;
  /** In percent. */
  salesGrowth: number | null;
  grossMargin: number | null;
}

export interface PeerComparison {
  own: PeerRow | null;
  /** At most five, nearest to this company by sales. */
  named: PeerRow[];
  /** Peers with a price and a share count that can be used, before each ratio leaves out losses. */
  found: number;
  /** The middle of the group on each ratio, and how many peers it is taken from; null under three. */
  middle: Record<Ratio, { value: number; peers: number } | null>;
}

export interface Shown {
  state: 'shown';
  ownPast: Record<Ratio, Line>;
  /** What the market paid at each year-end, oldest first; null where the ratio has no meaning. */
  pastRatios: Array<{ periodEnd: string; close: number | null } & Record<Ratio, number | null>>;
  similar: Record<Ratio, Line>;
  cashFlow: Line;
  cashFlowInputs: CashFlowInputs | null;
  /** How many ranges today's price sits below, inside and above. */
  count: Record<Place, number>;
}

export type FairValue = {
  symbol: string;
  price: number | null;
  priceDate: string | null;
  periodEnd: string | null;
  filed: string | null;
  /** Shown whether or not there is an estimate: a company that lost money can still be set beside its peers. */
  peers: PeerComparison;
} & (Shown | { state: 'none'; reason: NoEstimate });

const DAY_MS = 86_400_000;
const daysBetween = (from: string, to: string) => (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS;
const US_REPORTS = new Set(['10-K', '10-K/A', '10-KT']);
/** A year-end can fall in a run of closed days. */
const MAX_CLOSED_DAYS = 7;
/** A peer's year more than this much later than the company's own is a year the company has not reported yet. */
const PEER_LATER_DAYS = 92;
/** Shares do not move this far in a year without a split or a merger the figures cannot be put on one basis for. */
const SHARE_JUMP = 1.7;

/** The last close on or before a day. */
export function closeOn({ dates, closes }: DailyPrices, day: string): number | null {
  let at = -1;
  for (let i = 0; i < dates.length && dates[i]! <= day; i++) at = i;
  const close = closes[at];
  return close !== undefined && close > 0 && daysBetween(dates[at]!, day) <= MAX_CLOSED_DAYS ? close : null;
}

/**
 * 2-for-1, 3-for-2, 1-for-10. A factor like 1.281 or 1.25 is read as a spin-off the price source wrote as a split, where the
 * share count did not change. A real 5-for-4 split looks the same, so it gets no estimate rather than a wrong count.
 */
const isSplit = (factor: number) =>
  [factor, 1 / factor].some((value) => value > 1 && [1, 2].some((part) => Math.abs(value * part - Math.round(value * part)) < 1e-6));

/**
 * Each year's diluted shares in today's shares. Years before a jump no split explains (a listing, a merger, a split the
 * price source missed) are null: they cannot be put on today's basis. Null altogether when the newest year has no count,
 * or a spin-off sits in the price history.
 */
function sharesToday(years: YearFigures[], splits: CompanyInput['splits'], today: string): Array<number | null> | null {
  const oldest = years.flatMap((year) => (year.sharesFiled ? [year.sharesFiled] : [])).sort()[0];
  if (!oldest) return null;
  const since = splits.filter((split) => split.date > oldest && split.date <= today && Math.abs(split.factor - 1) > 1e-9);
  if (since.some((split) => !(split.factor > 0) || !isSplit(split.factor))) return null;
  const counts = years.map((year) =>
    year.dilutedShares === null ? null : since.reduce((count, split) => (split.date > year.sharesFiled! ? count * split.factor : count), year.dilutedShares),
  );
  let later = counts.at(-1) ?? null;
  if (later === null) return null;
  let trusted = true;
  for (let i = counts.length - 2; i >= 0; i--) {
    const count = counts[i];
    if (count === null || count === undefined) continue;
    trusted &&= count / later <= SHARE_JUMP && later / count <= SHARE_JUMP;
    if (trusted) later = count;
    else counts[i] = null;
  }
  return counts;
}

const figure = (year: YearFigures, ratio: Ratio) => (ratio === 'sales' ? year.sales : ratio === 'profit' ? year.netIncome : year.freeCash);
/** Price for each dollar of the figure; a loss or negative free cash has no such ratio. */
const priceTo = (price: number | null, value: number | null, shares: number | null) =>
  price === null || value === null || shares === null || value <= 0 ? null : price / (value / shares);

/** Between the ranked values, as a spreadsheet's PERCENTILE does it. */
export function percentile(values: number[], share: number): number {
  const ranked = [...values].sort((a, b) => a - b);
  const place = (ranked.length - 1) * share;
  const below = Math.floor(place);
  return ranked[below]! + ((ranked[below + 1] ?? ranked[below]!) - ranked[below]!) * (place - below);
}

function lineOf(low: number, high: number, price: number): Line {
  const { farFromPrice, widest } = ASSUMPTIONS;
  if (!(low > 0) || !Number.isFinite(high) || high > low * widest || high < price / farFromPrice || low > price * farFromPrice) return { state: 'none', reason: 'not_believable' };
  return { state: 'range', low, high, place: price < low ? 'below' : price > high ? 'above' : 'inside' };
}

/** With four or five year-ends, the second lowest to the second highest. */
function ownPastLine(ratios: Array<number | null>, now: number | null, shares: number, price: number, reports: number): Line {
  if (reports < ASSUMPTIONS.minReports) return { state: 'none', reason: 'little_history' };
  if (now === null) return { state: 'none', reason: 'not_in_filing' };
  if (now <= 0) return { state: 'none', reason: 'not_positive' };
  const usable = ratios.filter((ratio): ratio is number => ratio !== null).sort((a, b) => a - b);
  if (usable.length < ASSUMPTIONS.minYearEnds) return { state: 'none', reason: 'few_usable_years' };
  return lineOf((usable[1]! * now) / shares, (usable.at(-2)! * now) / shares, price);
}

/** Free cash for ten years, growth fading in a straight line to the long-run rate, then a long-run value; for the whole company. */
export function discountedCash(startingCash: number, growth: number, discount: number): number {
  const { years, longRunGrowth } = ASSUMPTIONS;
  let cash = startingCash;
  let total = 0;
  for (let year = 1; year <= years; year++) {
    cash *= 1 + growth + ((longRunGrowth - growth) * (year - 1)) / (years - 1);
    total += cash / (1 + discount) ** year;
  }
  return total + (cash * (1 + longRunGrowth)) / (discount - longRunGrowth) / (1 + discount) ** years;
}

/** The two cases' starting growth. When sales are shrinking they swap, so the low case is always the worse one. */
export function growthCases(salesGrowth: number): { low: number; high: number } {
  const { high, low } = ASSUMPTIONS;
  return salesGrowth >= 0
    ? { low: Math.min(salesGrowth * low.growthShare, low.growthCap), high: Math.min(salesGrowth, high.growthCap) }
    : { low: Math.max(salesGrowth, low.worstFall), high: Math.max(salesGrowth, low.worstFall) * low.growthShare };
}

function cashFlow({ years, cash, debt }: AccountsHistory, shares: number, price: number): { line: Line; inputs: CashFlowInputs | null } {
  const none = (reason: NoRange) => ({ line: { state: 'none', reason } as const, inputs: null });
  const { startingYears, growthYears, high, low } = ASSUMPTIONS;
  // Three years of growth is measured between four year-ends.
  if (years.length < growthYears + 1) return none('little_history');
  const starting = years.slice(-startingYears).map((year) => (year.freeCash === null || year.stockPay === null ? null : year.freeCash - year.stockPay));
  const now = years.at(-1)!.sales;
  const before = years.at(-1 - growthYears)!.sales;
  if (starting.some((value) => value === null) || now === null || before === null || cash === null || debt === null) return none('not_in_filing');
  const startingCash = (starting as number[]).reduce((sum, value) => sum + value, 0) / startingYears;
  if (startingCash <= 0 || now <= 0 || before <= 0) return none('not_positive');
  const salesGrowth = (now / before) ** (1 / growthYears) - 1;
  const growth = growthCases(salesGrowth);
  const perShare = (rate: number, discount: number) => (discountedCash(startingCash, rate, discount) + cash - debt) / shares;
  return {
    line: lineOf(perShare(growth.low, low.discount), perShare(growth.high, high.discount), price),
    inputs: { startingCash, salesGrowth, lowGrowth: growth.low, highGrowth: growth.high, cash, debt, shares },
  };
}

/** One company's ratios at its latest close, on its newest year that is not much later than `notAfter`. */
function row(company: CompanyInput, today: string, notAfter: string | null): PeerRow | null {
  const { accounts, prices, splits, symbol, name } = company;
  if (!secTicker(symbol) || !accounts || !US_REPORTS.has(accounts.form)) return null;
  const counts = sharesToday(accounts.years, splits, today);
  const price = closeOn(prices, today);
  if (!counts || price === null) return null;
  let at = accounts.years.length - 1;
  while (at >= 0 && notAfter !== null && daysBetween(notAfter, accounts.years[at]!.periodEnd) > PEER_LATER_DAYS) at--;
  const year = accounts.years[at];
  if (!year || counts[at] === null || daysBetween(year.periodEnd, today) > MAX_AGE_DAYS) return null;
  const before = accounts.years[at - 1]?.sales ?? null;
  return {
    symbol,
    name,
    periodEnd: year.periodEnd,
    sales: year.sales,
    priceTo: Object.fromEntries(RATIOS.map((ratio) => [ratio, priceTo(price, figure(year, ratio), counts[at]!)])) as PeerRow['priceTo'],
    salesGrowth: year.sales !== null && before !== null && before > 0 ? (year.sales / before - 1) * 100 : null,
    grossMargin: year.grossProfit !== null && year.sales !== null && year.sales > 0 ? (year.grossProfit / year.sales) * 100 : null,
  };
}

function comparePeers(company: CompanyInput, others: CompanyInput[], today: string): { comparison: PeerComparison; rows: PeerRow[] } {
  const own = row(company, today, null);
  const ownEnd = company.accounts?.years.at(-1)?.periodEnd ?? null;
  const seen = new Set([company.cik]);
  const rows = others.flatMap((other) => {
    if (company.industry === null || other.industry !== company.industry || seen.has(other.cik)) return [];
    const read = row(other, today, ownEnd);
    if (!read) return [];
    seen.add(other.cik);
    return [read];
  });
  const middle = Object.fromEntries(
    RATIOS.map((ratio) => {
      const values = ratiosOf(rows, ratio);
      return [ratio, values.length < ASSUMPTIONS.minPeers ? null : { value: percentile(values, 0.5), peers: values.length }];
    }),
  ) as PeerComparison['middle'];
  const size = own?.sales ?? null;
  const distance = (peer: PeerRow) => (size === null || size <= 0 || peer.sales === null || peer.sales <= 0 ? Infinity : Math.abs(Math.log(peer.sales / size)));
  const named = rows.length < ASSUMPTIONS.minPeers ? [] : [...rows].sort((a, b) => distance(a) - distance(b) || a.symbol.localeCompare(b.symbol)).slice(0, ASSUMPTIONS.peersNamed);
  return { comparison: { own, named, found: rows.length, middle }, rows };
}

const ratiosOf = (rows: PeerRow[], ratio: Ratio) => rows.flatMap((peer) => (peer.priceTo[ratio] === null ? [] : [peer.priceTo[ratio]!]));
/** Unspecified codes group companies that have nothing in common. */
const recordedIndustry = (code: string | null) => (code !== null && /^\d{3,4}$/.test(code) && Number(code) > 0 && Number(code) < 9_900 ? code.padStart(4, '0') : null);

/** `others` is every company Lyra covers; the ones in the same industry are picked here. `today` is YYYY-MM-DD. */
export function fairValue(input: CompanyInput, others: CompanyInput[], today: string): FairValue {
  // Some companies on the ASX file US accounts. Their price there is in Australian dollars, so the two never meet.
  const isUs = secTicker(input.symbol) !== null;
  const company = { ...input, industry: isUs ? recordedIndustry(input.industry) : null };
  const { accounts, prices, splits, industry } = company;
  const { comparison, rows } = comparePeers(company, others.map((other) => ({ ...other, industry: recordedIndustry(other.industry) })), today);
  const newest = accounts?.years.at(-1) ?? null;
  const price = closeOn(prices, today);
  const head = {
    symbol: company.symbol,
    price,
    priceDate: price === null ? null : (prices.dates.filter((date) => date <= today).at(-1) ?? null),
    periodEnd: newest?.periodEnd ?? null,
    filed: accounts?.filed ?? null,
    peers: comparison,
  };
  const none = (reason: NoEstimate): FairValue => ({ ...head, state: 'none', reason });

  if (!isUs) return none(tradeCurrency(input.symbol) === 'AUD' ? 'australian' : 'not_us');
  if (industry !== null && Number(industry) >= 6_000 && Number(industry) <= 6_799) return none('financial');
  if (!accounts || !newest) return none('no_accounts');
  // A foreign company's US share can stand for several of its own, or a part of one, and the filing's count is of its own.
  if (!US_REPORTS.has(accounts.form)) return none('foreign_report');
  if (daysBetween(newest.periodEnd, today) > MAX_AGE_DAYS) return none('stale');
  if (newest.netIncome === null) return none('no_accounts');
  if (newest.netIncome <= 0) return none('loss');
  const lately = accounts.years.slice(-ASSUMPTIONS.startingYears).flatMap((year) => (year.freeCash === null ? [] : [year.freeCash]));
  if (lately.length > 0 && lately.reduce((sum, value) => sum + value, 0) <= 0) return none('no_free_cash');
  if (price === null) return none('no_price');
  const counts = sharesToday(accounts.years, splits, today);
  const shares = counts?.at(-1);
  if (!counts || !shares) return none('share_count');

  const pastRatios = accounts.years.map((year, i) => {
    const close = closeOn(prices, year.periodEnd);
    const ratios = Object.fromEntries(RATIOS.map((ratio) => [ratio, priceTo(close, figure(year, ratio), counts[i]!)])) as Record<Ratio, number | null>;
    return { periodEnd: year.periodEnd, close, ...ratios };
  });
  const ownPast = Object.fromEntries(
    RATIOS.map((ratio) => [ratio, ownPastLine(pastRatios.map((year) => year[ratio]), figure(newest, ratio), shares, price, accounts.years.length)]),
  ) as Shown['ownPast'];
  const similar = Object.fromEntries(
    RATIOS.map((ratio): [Ratio, Line] => {
      const now = figure(newest, ratio);
      const values = ratiosOf(rows, ratio);
      if (industry === null) return [ratio, { state: 'none', reason: 'no_industry' }];
      if (now === null) return [ratio, { state: 'none', reason: 'not_in_filing' }];
      if (now <= 0) return [ratio, { state: 'none', reason: 'not_positive' }];
      if (values.length < ASSUMPTIONS.minPeers) return [ratio, { state: 'none', reason: 'few_peers' }];
      return [ratio, lineOf((percentile(values, 0.25) * now) / shares, (percentile(values, 0.75) * now) / shares, price)];
    }),
  ) as Shown['similar'];
  const flow = cashFlow(accounts, shares, price);
  const count: Shown['count'] = { below: 0, inside: 0, above: 0 };
  for (const line of [...Object.values(ownPast), ...Object.values(similar), flow.line]) if (line.state === 'range') count[line.place]++;
  return { ...head, state: 'shown', ownPast, pastRatios, similar, cashFlow: flow.line, cashFlowInputs: flow.inputs, count };
}
