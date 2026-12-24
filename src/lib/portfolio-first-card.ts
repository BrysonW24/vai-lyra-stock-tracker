import { compareWithIndex, leftOutWords, notCompared, notComparedWords, sameMoneyLines, type Comparison } from '@/lib/portfolio-frame';
import { holdingLines, indexLine, timeWeightedLine, type ClosesBySymbol, type LineSpan, type NotInLine, type PeriodSpan } from '@/lib/portfolio-lines';
import { currencyOf, hasCost, isPriced } from '@/lib/portfolio-totals';
import type { ActionsBySymbol } from '@/lib/request-holding-actions';
import type { FrameMarket } from '@/lib/request-portfolio-frame';
import type { PortfolioHolding } from '@/types/scanner';

/**
 * Portfolio's first card (portfolio-v3.html, which the founder approved on 24 Dec 2026): you against the S&P 500
 * as a picture. Two views, "You" (your one line and the index) and "By holding" (a line for each holding), over a
 * week, a month, a year or since you bought. This file works out what the card says and draws; the component
 * only places kit pieces.
 *
 * Two questions, kept apart (Lyra-comms' ruling, 24 Dec): "since bought" is the same money put into the index on
 * each purchase day (`compareWithIndex`, `sameMoneyLines`); a week, a month and a year are time weighted
 * (`timeWeightedLine`). The labels say which.
 */

export const CARD_VIEWS = ['you', 'holdings'] as const;
export type CardView = (typeof CARD_VIEWS)[number];

/** What /api/portfolio/frame returns, as far as this card reads it. */
export type CardMarket = Pick<FrameMarket, 'audPerUsd' | 'indices' | 'funds'>;

type Tone = 'up' | 'down' | 'flat';

export interface CardHead {
  label: string;
  /** The gap in points. Left out when it cannot be worked out: there is then no figure, never a nought. */
  value?: string;
  tone?: Tone;
  /** Both percents, yours first: "+18.4% against +16.3%". */
  change?: string;
  /** The small lines under the figure, one sentence each: what the figure covers and how it is measured. */
  notes: string[];
}

export interface YouCard {
  head: CardHead;
  /** Null when no line can be drawn: `facts` then says why. */
  chart: { own: Array<number | null>; index: Array<number | null> | null; days: string[]; label: string } | null;
  /** The index's entry in the legend. Your own figure is in the head. */
  indexKey: { name: string; value: string } | null;
  /** Sentences under the picture: what the figure counts, what was left out and why. */
  facts: string[];
  /** Holdings with something missing that the reader can add, to open from the card. */
  open: string[];
}

export interface HoldingsCard {
  /** The small lines under the card's name, one sentence each: the period, and what each line is. */
  notes: string[];
  chart: { lines: Array<{ name: string; points: Array<number | null> }>; index: Array<number | null> | null; days: string[]; label: string } | null;
  /** One a line, the largest holding first, each with its change. */
  keys: Array<{ name: string; value: string }>;
  indexKey: { name: string; value: string } | null;
  facts: string[];
  /** Holdings with no purchase date, to open from the card. */
  open: string[];
}

const INDEX = 'S&P 500';
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const PERIOD: Record<PeriodSpan, string> = { '1W': 'week', '30D': '30 days', '1M': 'month', '1Y': 'year' };

const round1 = (value: number) => Math.round(value * 10) / 10;
/** "+18.4%", "-0.4%", and "0.0%" for a move too small to have a side. */
export const signedPct = (value: number): string => {
  const rounded = round1(value);
  return `${rounded > 0 ? '+' : rounded < 0 ? '-' : ''}${Math.abs(rounded).toFixed(1)}%`;
};
const toneOf = (value: number): Tone => (round1(value) > 0 ? 'up' : round1(value) < 0 ? 'down' : 'flat');
const parts = (day: string) => day.split('-').map(Number) as [number, number, number];
const weekday = (day: string) => {
  const [year, month, date] = parts(day);
  return WEEKDAYS[new Date(Date.UTC(year, month - 1, date)).getUTCDay()]!;
};
/** "Wed 23 Dec" */
const dayOfWeekWords = (day: string) => `${weekday(day)} ${parts(day)[2]} ${MONTHS[parts(day)[1] - 1]}`;
/** More names than this and the sentence gives the first three and counts the rest: a broker file can bring thirty with no date. */
const NAMED = 4;
const list = (names: string[]) => {
  if (names.length > NAMED) return `${names.slice(0, 3).join(', ')} and ${names.length - 3} more`;
  return names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
};

/**
 * The gap as the card's big figure, with its tone and both percents. Worked from the two figures as printed, so
 * "+18.4% against +16.3%" is never beside "+2.0 points".
 */
function gap(yours: number, index: number): Pick<CardHead, 'value' | 'tone' | 'change'> {
  const points = round1(round1(yours) - round1(index));
  return {
    value: `${points > 0 ? '+' : points < 0 ? '-' : ''}${Math.abs(points).toFixed(1)} points`,
    tone: toneOf(points),
    change: `${signedPct(yours)} against ${signedPct(index)}`,
  };
}

/**
 * The dates along the foot of a chart (founder rule 16: a graph shows its time horizon). Up to four, spread
 * evenly over the days drawn, the first and the last always among them. Days of the week for a period of ten
 * days or less, dates up to three months, months beyond that, with the year where it changes.
 */
export function footDays(days: string[]): string[] {
  if (days.length < 2) return [];
  const count = Math.min(4, days.length);
  const picked = Array.from({ length: count }, (_, place) => days[Math.round((place * (days.length - 1)) / (count - 1))]!);
  const length = (Date.parse(`${days[days.length - 1]}T00:00:00Z`) - Date.parse(`${days[0]}T00:00:00Z`)) / 86_400_000;
  if (length <= 10) return picked.map(weekday);
  if (length <= 92) return picked.map((day) => `${parts(day)[2]} ${MONTHS[parts(day)[1] - 1]}`);
  return picked.map((day, place) => {
    const [year, month] = parts(day);
    const named = place === 0 || parts(picked[place - 1]!)[0] !== year;
    return named ? `${MONTHS[month - 1]} ${year}` : MONTHS[month - 1]!;
  });
}

/**
 * The period the card opens on. "Since bought" needs a purchase day, and a broker's holdings file brings none: a
 * book with no dated holding opens on the year, where every holding has a line, and "Since bought" stays one tap
 * away to say what is missing.
 */
export function firstSpan(holdings: PortfolioHolding[]): LineSpan {
  return holdings.some((holding) => holding.purchaseDate) ? 'Bought' : '1Y';
}

/**
 * Whether the card can give ONE figure for the holdings against the S&P 500. It can when every holding is in US
 * dollars. A book with Australian dollar holdings needs each day's exchange rate to be set against a US index,
 * and that is not read yet, so the "You" view is left out for it and the card says nothing of it.
 */
export function canDrawYou(holdings: PortfolioHolding[]): boolean {
  return holdings.length > 0 && holdings.every((holding) => currencyOf(holding) === 'USD');
}

const NOT_IN_LINE: Record<NotInLine, string> = { price: 'no price', rate: 'no exchange rate', closes: 'no daily prices read', new: 'bought on the last day' };

/** "Left out: AMD (no price); TSLA and MSFT (bought on the last day)." */
function notInLineWords(leftOut: Array<{ symbol: string; reason: NotInLine }>): string | null {
  if (leftOut.length === 0) return null;
  const groups: Array<{ reason: NotInLine; names: string[] }> = [];
  for (const row of leftOut) {
    const group = groups.find((g) => g.reason === row.reason);
    if (group) group.names.push(row.symbol);
    else groups.push({ reason: row.reason, names: [row.symbol] });
  }
  return `Left out: ${groups.map((g) => `${list(g.names)} (${NOT_IN_LINE[g.reason]})`).join('; ')}.`;
}

type NoLine = 'price' | 'rate' | 'date' | 'split' | 'cost' | 'closes';
const NO_LINE: Record<NoLine, string> = { price: 'no price', rate: 'no exchange rate', date: 'no purchase date', split: 'split not checked', cost: 'no cost saved', closes: 'no daily prices read' };

/** "No line for CSL.AX (no purchase date); AMD (no price)." */
function noLineWords(rows: Array<{ symbol: string; reason: NoLine }>): string | null {
  if (rows.length === 0) return null;
  const groups: Array<{ reason: NoLine; names: string[] }> = [];
  for (const row of rows) {
    const group = groups.find((g) => g.reason === row.reason);
    if (group) group.names.push(row.symbol);
    else groups.push({ reason: row.reason, names: [row.symbol] });
  }
  return `No line for ${groups.map((g) => `${list(g.names)} (${NO_LINE[g.reason]})`).join('; ')}.`;
}

/** How many of the names the comparison counted: "3 of your 4 holdings, 80% of their value". */
function coverOf(row: Comparison, holdings: PortfolioHolding[]): string {
  const names = new Set(holdings.filter((holding) => currencyOf(holding) === row.currency).map((holding) => holding.symbol)).size;
  const counted = names - row.leftOut.filter((left) => !left.partly).length;
  const share = row.coveredPct === null ? null : Math.floor(row.coveredPct);
  return `${counted} of your ${names} holdings${share === null ? '' : `, ${share < 1 ? 'under 1' : share}% of their value`}`;
}

function youSinceBought(holdings: PortfolioHolding[], market: CardMarket, closes: ClosesBySymbol | null, actions: ActionsBySymbol | null): YouCard {
  const compared = compareWithIndex(holdings, market.indices, market.funds, actions);
  const row = compared.find((found) => found.currency === 'USD');
  if (!row) {
    const missing = notCompared(holdings, compared, market.indices).find((found) => found.currency === 'USD');
    const why = missing ? [notComparedWords(missing), leftOutWords(missing.leftOut, missing.seriesFrom)] : [];
    return {
      head: { label: `You against the ${INDEX}`, notes: ['Since you bought.'] },
      chart: null,
      indexKey: null,
      facts: why.filter((line): line is string => Boolean(line)),
      open: missing ? missing.leftOut.filter((left) => left.reason === 'date').map((left) => left.symbol) : [],
    };
  }
  const part = row.leftOut.length > 0;
  const dividends = row.withDividends ? 'Dividends counted on both sides.' : 'Price only on both sides: no dividends in either.';
  const lines = closes ? sameMoneyLines(holdings, row, closes, market.indices, market.funds, actions) : null;
  const facts = [
    part ? dividends : null,
    row.withDividends ? `The ${INDEX} side is an index fund (SPY) with its dividends put back in.` : null,
    lines ? null : 'No line is drawn: the daily prices of every holding counted could not be read.',
    leftOutWords(row.leftOut, row.seriesFrom, row.withDividends),
  ];
  return {
    head: {
      label: part ? `Part of your holdings against the ${INDEX}` : `You against the ${INDEX}`,
      ...gap(row.yoursPct, row.indexPct),
      notes: part ? [`${coverOf(row, holdings)}.`, 'Since you bought.'] : ['Since you bought.', dividends],
    },
    chart: lines
      ? {
          own: lines.yours,
          index: lines.index,
          days: footDays(lines.days),
          label: `Your return since you bought, ${signedPct(row.yoursPct)}, against the same money in the ${INDEX}, ${signedPct(row.indexPct)}`,
        }
      : null,
    indexKey: { name: `${INDEX}, same money`, value: signedPct(row.indexPct) },
    facts: facts.filter((line): line is string => Boolean(line)),
    open: row.leftOut.filter((left) => left.reason === 'date').map((left) => left.symbol),
  };
}

function youOverPeriod(holdings: PortfolioHolding[], market: CardMarket, closes: ClosesBySymbol | null, span: PeriodSpan): YouCard {
  const period = PERIOD[span];
  const line = closes ? timeWeightedLine(holdings, closes, market.indices.USD, market.audPerUsd, span) : null;
  const label = `Your holdings against the ${INDEX}`;
  const none = (...facts: string[]): YouCard => ({ head: { label, notes: [`The ${period}.`] }, chart: null, indexKey: null, facts, open: [] });
  if (!line) return none('No line is drawn: the daily prices of your holdings could not be read.');
  const end = line.days[line.days.length - 1]!;
  const left = notInLineWords(line.leftOut);
  if (line.changePct === null || line.from === null) {
    return { ...none(`Held for under two days of this ${period}.`, 'Too short for a line.'), head: { label, notes: [`The ${period} to ${dayOfWeekWords(end)}.`] } };
  }
  const short = line.from > line.days[0]!;
  const dates = short
    ? `From ${dayOfWeekWords(line.from)}, the first day you held, to ${dayOfWeekWords(end)}.`
    : `The ${period} to ${dayOfWeekWords(end)}.`;
  const notes = [dates, 'Each day, the move of what you held.'];
  const facts = [
    line.index ? null : `The ${INDEX} could not be read, so your line is drawn alone.`,
    line.undated.length ? `${list(line.undated)} ${line.undated.length > 1 ? 'have' : 'has'} no purchase date, so ${line.undated.length > 1 ? 'they are' : 'it is'} counted for the whole ${period}.` : null,
    line.lastDayOpen ? 'The last day is still trading, so its point is the day so far.' : null,
    left,
  ];
  // The line starts where you first held, so the days before it are not drawn and the dates run from there.
  const start = line.days.indexOf(line.from);
  const days = line.days.slice(start);
  return {
    head: line.index
      ? { label: left ? `Part of your holdings against the ${INDEX}` : label, ...gap(line.changePct, line.index.changePct), notes }
      : { label: left ? 'Part of your holdings' : 'Your holdings', value: signedPct(line.changePct), tone: toneOf(line.changePct), notes },
    chart: {
      own: line.points.slice(start),
      index: line.index ? line.index.points.slice(start) : null,
      days: footDays(days),
      label: line.index
        ? `Your holdings over the ${period}, ${signedPct(line.changePct)}, against the ${INDEX}, ${signedPct(line.index.changePct)}`
        : `Your holdings over the ${period}, ${signedPct(line.changePct)}`,
    },
    indexKey: line.index ? { name: INDEX, value: signedPct(line.index.changePct) } : null,
    facts: facts.filter((fact): fact is string => Boolean(fact)),
    open: [],
  };
}

/** The "You" view: one line for your holdings against the index. Call it only when `canDrawYou`. */
export function youCard(holdings: PortfolioHolding[], market: CardMarket, closes: ClosesBySymbol | null, actions: ActionsBySymbol | null, span: LineSpan): YouCard {
  return span === 'Bought' ? youSinceBought(holdings, market, closes, actions) : youOverPeriod(holdings, market, closes, span);
}

/**
 * The "By holding" view: a line for each holding and the index dashed. Each line is that share's own price in
 * its own currency, so no one figure is made of a book in two currencies. On "since bought" a line starts on the
 * day the share was bought and is measured from the average price paid; over a period it is the share's price
 * over those days. The index is measured from the first day drawn.
 */
export function holdingsCard(holdings: PortfolioHolding[], market: CardMarket, closes: ClosesBySymbol | null, span: LineSpan): HoldingsCard {
  const lines = closes ? holdingLines(holdings, closes, market.audPerUsd, span) : null;
  const since = span === 'Bought';
  const twoCurrencies = new Set(holdings.filter((holding) => isPriced(holding) && holding.quantity > 0).map(currencyOf)).size > 1;
  const whyNoLine = (name: string): NoLine => {
    const lots = holdings.filter((holding) => holding.symbol === name);
    if (!lots.some((holding) => isPriced(holding) && holding.quantity > 0)) return 'price';
    if (twoCurrencies && market.audPerUsd === null && lots.some((holding) => currencyOf(holding) !== 'AUD')) return 'rate';
    if (since && lots.some((holding) => !holding.purchaseDate)) return 'date';
    if (since && lots.some((holding) => holding.splitCheck)) return 'split';
    if (since && lots.some((holding) => !hasCost(holding))) return 'cost';
    return 'closes';
  };
  const names = [...new Set(holdings.map((holding) => holding.symbol))];
  const drawn = new Set(lines?.lines.map((line) => line.symbol) ?? []);
  const without = closes ? names.filter((name) => !drawn.has(name)).map((symbol) => ({ symbol, reason: whyNoLine(symbol) })) : [];
  const noLine = noLineWords(without);
  const open = without.filter((row) => row.reason === 'date').map((row) => row.symbol);
  if (!lines) {
    return {
      notes: [since ? 'Since you bought.' : `The ${PERIOD[span]}.`],
      chart: null,
      keys: [],
      indexKey: null,
      facts: [noLine ?? 'No line is drawn: the daily prices of your holdings could not be read.'],
      open,
    };
  }
  const end = lines.days[lines.days.length - 1]!;
  const index = indexLine(market.indices.USD, lines.days);
  const facts = [
    index ? null : `The ${INDEX} could not be read, so it is not drawn.`,
    lines.lines.some((line) => line.lastDayOpen) ? 'The last day is still trading, so its point is the day so far.' : null,
    noLine,
  ];
  return {
    notes: since
      ? ['Since you bought.', 'Each line starts on the day you bought.']
      : [`The ${PERIOD[span]} to ${dayOfWeekWords(end)}.`, `Each line is that share's price over the ${PERIOD[span]}.`],
    chart: {
      lines: lines.lines.map((line) => ({ name: line.symbol, points: line.points })),
      index: index?.points ?? null,
      days: footDays(lines.days),
      label: `${since ? 'Each holding since you bought it' : `Each holding over the ${PERIOD[span]}`}: ${lines.lines.map((line) => `${line.symbol} ${signedPct(line.changePct)}`).join(', ')}${index ? `. The ${INDEX} ${signedPct(index.changePct)}` : ''}`,
    },
    keys: lines.lines.map((line) => ({ name: line.symbol, value: signedPct(line.changePct) })),
    indexKey: index ? { name: INDEX, value: signedPct(index.changePct) } : null,
    facts: facts.filter((fact): fact is string => Boolean(fact)),
    open,
  };
}
