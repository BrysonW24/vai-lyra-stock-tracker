import { compareWithIndex, leftOutWords, notCompared, notComparedWords, sameMoneyLines, type Comparison } from '@/lib/portfolio-frame';
import { holdingLines, indexLine, timeWeightedLine, type ClosesBySymbol, type LeftOutOfLine, type LineSpan, type NotInLine, type PeriodSpan } from '@/lib/portfolio-lines';
import { heldPriceWords, heldSessions } from '@/lib/mark-price';
import { currencyOf, SHARES_UNCLEAR } from '@/lib/portfolio-totals';
import { priceDayOf } from '@/lib/price-as-of';
import type { ActionsBySymbol } from '@/lib/request-holding-actions';
import type { FrameMarket } from '@/lib/request-portfolio-frame';
import { dayWords } from '@/lib/track-record';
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
/** The money both lines are measured in. */
export type CardMoney = 'USD' | 'AUD';

export type CardMarket = Pick<FrameMarket, 'audPerUsd' | 'indices' | 'funds'>;

/** What the card calls the holdings it is given. A sample book, or one kept on this device, passes its own words. */
export interface CardLabels {
  /** Over the figure, since bought. */
  since: string;
  /** Over the figure for a week, a month or a year, and over a card with no one figure. */
  period: string;
  /** Over the figure when it covers part of the holdings. */
  part: string;
  /** The switch to the one line. */
  one: string;
  /** Before the days, on a line for each holding since its own purchase. */
  bought: string;
  /** "the daily prices of your holdings could not be read". */
  held: string;
  /** Whose purchase: "the day you bought". */
  buyDay: string;
  /** Only a line for each holding: nobody holds these, so there is no one line of theirs. */
  eachOnly?: boolean;
}

export const YOUR_LABELS: CardLabels = {
  since: 'You against the S&P 500',
  period: 'Your holdings against the S&P 500',
  part: 'Part of your holdings against the S&P 500',
  one: 'You',
  bought: 'Since you bought',
  held: 'your holdings',
  buyDay: 'the day you bought',
};

/** Look around's sample (look-around-v3.html, frame 2). */
export const SAMPLE_LABELS: CardLabels = {
  since: 'A sample against the S&P 500',
  period: 'A sample against the S&P 500',
  part: 'Part of the sample against the S&P 500',
  one: 'Together',
  bought: 'Since each was bought',
  held: 'the sample holdings',
  buyDay: 'the day it was bought',
  eachOnly: true,
};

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
  /** `days` are the few dates along its foot, and `dates` every day drawn, one for each figure. */
  chart: { own: Array<number | null>; index: Array<number | null> | null; days: string[]; dates: string[]; label: string } | null;
  /** The index's entry in the legend. Your own figure is in the head. */
  indexKey: { name: string; value: string } | null;
  /** Your own change over the line, sign included, for a legend that names both lines. Null with no figure. */
  yours: string | null;
  /** The last day the figures reach, in words: "Wed 23 Dec". Null with no figure. */
  to: string | null;
  /** Sentences under the picture: how the line is measured, what was left out and why. */
  facts: string[];
  /** Holdings with something missing that the reader can add, to open from the card. */
  open: string[];
  /**
   * What is still to be said of the figure when it stands over "By holding", whose own sentences are about its lines:
   * who the figure leaves out though they have a line, and that dividends are in the figure and not in the lines.
   */
  overLines: string[];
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
export const dayOfWeekWords = (day: string) => `${weekday(day)} ${parts(day)[2]} ${MONTHS[parts(day)[1] - 1]}`;
/** More names than this and the sentence gives the first three and counts the rest: a broker file can bring thirty with no date. */
const NAMED = 4;
export const nameList = (names: string[]) => {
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

/** The view the card opens on. One line needs a purchase day too, so a book with none opens on By holding. */
export function firstView(holdings: PortfolioHolding[]): CardView {
  return canChartHome(holdings) && holdings.some((holding) => holding.purchaseDate) ? 'you' : 'holdings';
}

/**
 * Whether Home's card keeps room for its chart: something held is in US dollars. All of it in US dollars is drawn as it
 * is; with Australian dollar holdings beside it, both are restated in Australian dollars at each day's rate.
 */
export function canChartHome(holdings: ReadonlyArray<PortfolioHolding>): boolean {
  return holdings.some((holding) => currencyOf(holding) === 'USD');
}

/**
 * Whether the holdings give ONE figure against the S&P 500 as they are: every holding is in US dollars. A book with
 * Australian dollar holdings beside them is first restated at each day's exchange rate (`inAustralianDollars`), and
 * then drawn in Australian dollars; see `canChartHome`.
 */
export function canDrawYou(holdings: PortfolioHolding[]): boolean {
  return holdings.length > 0 && holdings.every((holding) => currencyOf(holding) === 'USD');
}

export const WHY: Record<NotInLine, string> = {
  price: 'no price',
  rate: 'no exchange rate',
  closes: 'no daily prices read',
  date: 'no purchase date',
  checking: 'checking for a split',
  split: 'split not checked',
  cost: 'no cost saved',
  early: 'bought before the daily prices start',
  new: 'bought too recently for a line',
  unclear: SHARES_UNCLEAR,
};

/** "AMD (no price); part of TSLA (no purchase date)": each reason once, with the names it holds for. */
export function whyWords(rows: Array<LeftOutOfLine & { partly?: boolean }>): string {
  const groups: Array<{ reason: NotInLine; partly: boolean; names: string[] }> = [];
  for (const { symbol, reason, partly = false } of rows) {
    const group = groups.find((g) => g.reason === reason && g.partly === partly);
    if (group) group.names.push(symbol);
    else groups.push({ reason, partly, names: [symbol] });
  }
  return groups.map((g) => `${g.partly ? 'part of ' : ''}${nameList(g.names)} (${WHY[g.reason]})`).join('; ');
}

const toOpen = (rows: Array<{ symbol: string; reason: string }>) => rows.filter((row) => row.reason === 'date').map((row) => row.symbol);

/** "Your holdings against the S&P 500" is "Your holdings" when the index was not read: the label claims no comparison. */
const withoutIndex = (label: string) => label.replace(` against the ${INDEX}`, '');

/** How many of the names the comparison counted: "3 of your 4 holdings, 80% of their value". */
function coverOf(row: Comparison, holdings: PortfolioHolding[]): string {
  const names = new Set(holdings.filter((holding) => currencyOf(holding) === row.currency).map((holding) => holding.symbol)).size;
  const counted = names - row.leftOut.filter((left) => !left.partly).length;
  const share = row.coveredPct === null ? null : Math.floor(row.coveredPct);
  return `${counted} of your ${names} holdings${share === null ? '' : `, ${share < 1 ? 'under 1' : share}% of their value`}`;
}

/**
 * The day both sides run to, in one sentence when it is the same day. The index has its own last close, and your side is
 * worked out at each share's latest price, which can be a day later or from a session still open: then each says its own.
 */
function sinceBoughtTo(holdings: PortfolioHolding[], row: Comparison): string[] {
  const out = new Set(row.leftOut.filter((left) => !left.partly).map((left) => left.symbol));
  const counted = holdings.filter((holding) => currencyOf(holding) === row.currency && !out.has(holding.symbol));
  const sessions = heldSessions(counted);
  const day = dayOfWeekWords(row.indexDate);
  const apart = sessions.some((session) => session.open || session.early || session.oldest || session.day !== row.indexDate);
  // A price that came with no day cannot be set against the index's day.
  if (!apart || sessions.some((session) => session.undated)) return [`Since you bought, to ${day}.`];
  return [`Since you bought, with the ${INDEX} to ${day}.`, `${heldPriceWords(counted)}.`];
}

function youSinceBought(holdings: PortfolioHolding[], market: CardMarket, closes: ClosesBySymbol | null, actions: ActionsBySymbol | null, labels: CardLabels, money: CardMoney): YouCard {
  const compared = compareWithIndex(holdings, market.indices, market.funds, actions);
  const row = compared.find((found) => found.currency === money);
  if (!row) {
    const missing = notCompared(holdings, compared, market.indices).find((found) => found.currency === money);
    // In Australian dollars the index is still the S&P 500, restated: the usual words would name the ASX 200.
    const words = !missing ? null : money === 'USD' ? notComparedWords(missing) : missing.unread ? `The ${INDEX} could not be read, so your holdings are not set against it.` : `No return against the ${INDEX}: none of your holdings could be counted.`;
    const why = missing ? [words, leftOutWords(missing.leftOut, missing.seriesFrom)] : [];
    return {
      head: { label: labels.since, notes: ['Since you bought.'] },
      chart: null,
      indexKey: null,
      yours: null,
      to: null,
      facts: why.filter((line): line is string => Boolean(line)),
      open: missing ? toOpen(missing.leftOut) : [],
      overLines: [],
    };
  }
  const part = row.leftOut.length > 0;
  const sinceTo = sinceBoughtTo(holdings, row);
  const dividends = row.withDividends ? 'Dividends counted on both sides.' : 'Price only on both sides: no dividends in either.';
  const read = closes ? sameMoneyLines(holdings, row, closes, market.indices, market.funds, actions) : null;
  // Bought on the last day read, or after it: one point is no line.
  const lines = read && read.days.length > 1 ? read : null;
  const facts = [
    part ? dividends : null,
    row.withDividends ? `The ${INDEX} side is an index fund (SPY) with its dividends put back in.` : null,
    lines ? null : read ? 'No line is drawn yet: there is only one day since you bought.' : 'No line is drawn: the daily prices of every holding counted could not be read.',
    leftOutWords(row.leftOut, row.seriesFrom, row.withDividends),
  ];
  return {
    head: {
      label: part ? labels.part : labels.since,
      ...gap(row.yoursPct, row.indexPct),
      notes: part ? [`${coverOf(row, holdings)}.`, ...sinceTo] : [...sinceTo, dividends],
    },
    chart: lines
      ? {
          own: lines.yours,
          index: lines.index,
          days: footDays(lines.days),
          dates: lines.days,
          label: `Your return since you bought, ${signedPct(row.yoursPct)}, against the same money in the ${INDEX}, ${signedPct(row.indexPct)}`,
        }
      : null,
    indexKey: { name: `${INDEX}, same money`, value: signedPct(row.indexPct) },
    yours: signedPct(row.yoursPct),
    to: dayOfWeekWords(row.indexDate),
    facts: facts.filter((line): line is string => Boolean(line)),
    open: toOpen(row.leftOut),
    overLines: [...(part ? [dividends] : []), ...(row.withDividends ? ['The lines are prices, without dividends.'] : [])],
  };
}

function youOverPeriod(holdings: PortfolioHolding[], market: CardMarket, closes: ClosesBySymbol | null, span: PeriodSpan, labels: CardLabels, money: CardMoney): YouCard {
  const period = PERIOD[span];
  const line = closes ? timeWeightedLine(holdings, closes, market.indices[money], market.audPerUsd, span) : null;
  if (!line) {
    return {
      head: { label: labels.period, notes: [`The ${period}.`] },
      chart: null,
      indexKey: null,
      yours: null,
      to: null,
      facts: ['No line is drawn: the daily prices of your holdings could not be read.'],
      open: [],
      overLines: [],
    };
  }
  const end = line.days[line.days.length - 1];
  const left = line.leftOut.length ? `Left out: ${whyWords(line.leftOut)}.` : null;
  const toEnd = end ? `The ${period} to ${dayOfWeekWords(end)}.` : `The ${period}.`;
  if (line.changePct === null || line.from === null) {
    return { head: { label: labels.period, notes: [toEnd] }, chart: null, indexKey: null, yours: null, to: null, facts: ['No line is drawn.', ...(left ? [left] : [])], open: toOpen(line.leftOut), overLines: [] };
  }
  // The whole period stays on the axis: a line that starts part way starts part way along it, and is never stretched.
  const dates = line.from > line.days[0]! ? `From ${dayOfWeekWords(line.from)}, the first day you held, to ${dayOfWeekWords(end!)}.` : toEnd;
  const facts = [
    'Each day, the price move of what you held.',
    line.index ? null : `The ${INDEX} could not be read, so your line is drawn alone.`,
    line.lastDayOpen ? 'The last day is still trading, so its point is the day so far.' : null,
    left,
  ];
  return {
    head: line.index
      ? { label: left ? labels.part : labels.period, ...gap(line.changePct, line.index.changePct), notes: [dates] }
      : { label: withoutIndex(left ? labels.part : labels.period), value: signedPct(line.changePct), tone: toneOf(line.changePct), notes: [dates] },
    chart: {
      own: line.points,
      index: line.index?.points ?? null,
      days: footDays(line.days),
      dates: line.days,
      label: line.index
        ? `Your holdings over the ${period}, ${signedPct(line.changePct)}, against the ${INDEX}, ${signedPct(line.index.changePct)}`
        : `Your holdings over the ${period}, ${signedPct(line.changePct)}`,
    },
    indexKey: line.index ? { name: INDEX, value: signedPct(line.index.changePct) } : null,
    yours: signedPct(line.changePct),
    to: dayOfWeekWords(end!),
    facts: facts.filter((fact): fact is string => Boolean(fact)),
    open: toOpen(line.leftOut),
    overLines: left ? [left] : [],
  };
}

/**
 * The "You" view: one line for your holdings against the index. Call it only when `canDrawYou`, or with `money` 'AUD' and
 * everything already restated in Australian dollars (`inAustralianDollars`), the S&P 500 included.
 */
export function youCard(holdings: PortfolioHolding[], market: CardMarket, closes: ClosesBySymbol | null, actions: ActionsBySymbol | null, span: LineSpan, labels: CardLabels = YOUR_LABELS, money: CardMoney = 'USD'): YouCard {
  return span === 'Bought' ? youSinceBought(holdings, market, closes, actions, labels, money) : youOverPeriod(holdings, market, closes, span, labels, money);
}

/**
 * The "By holding" view: a line for each holding and the index dashed. Each line is that share's own price in
 * its own currency, so no one figure is made of a book in two currencies. On "since bought" a line starts on the
 * day the share was bought and is measured from the average price paid; over a period it is the share's price
 * over those days, or from the day it was bought when that is later. The index is measured from the first day drawn.
 */
export function holdingsCard(holdings: PortfolioHolding[], market: CardMarket, closes: ClosesBySymbol | null, span: LineSpan, labels: CardLabels = YOUR_LABELS): HoldingsCard {
  const read = closes ? holdingLines(holdings, closes, market.audPerUsd, span) : null;
  const period = span === 'Bought' ? null : PERIOD[span];
  const left = read?.leftOut ?? [];
  const noLine = left.length ? `No line for ${whyWords(left)}.` : null;
  if (!read || read.lines.length === 0) {
    return {
      notes: [period ? `The ${period}.` : `${labels.bought}.`],
      chart: null,
      keys: [],
      indexKey: null,
      facts: [noLine ?? `No line is drawn: the daily prices of ${labels.held} could not be read.`],
      open: toOpen(left),
    };
  }
  const { lines, days } = read;
  const end = days[days.length - 1]!;
  const index = indexLine(market.indices.USD, days);
  const indexTo = index ? market.indices.USD!.dates.at(-1)! : null;
  // With every line starting on one day the index is measured over what they are. Otherwise the legend's figure is not
  // the one beside yours, which counts each purchase from its own day, so the day it is measured from is said.
  const apart = lines.some((line) => line.from !== days[0]);
  const behind = lines.filter((line) => line.to < end);
  const latest = behind.map((line) => line.to).sort().pop();
  // Since bought, a line ends on the price its row shows, which can be from a day still trading.
  const endWords = period ? 'last close' : 'price from';
  const facts = [
    index ? null : `The ${INDEX} could not be read, so it is not drawn.`,
    // A share with no price at the start of the period says from when, by name (Lyra-comms, 24 Dec).
    ...lines.filter((line) => line.late === 'listed').map((line) => `${line.symbol} starts on ${dayWords(line.from)}, the first day it has a price.`),
    lines.some((line) => line.lastDayOpen) ? 'The last day is still trading, so its point is the day so far.' : null,
    indexTo && indexTo < end ? `${INDEX}: last close ${dayOfWeekWords(indexTo)}.` : null,
    latest ? `${nameList(behind.filter((line) => line.to === latest).map((line) => line.symbol))}: ${endWords} ${dayOfWeekWords(latest)}.` : null,
    ...behind.filter((line) => line.to !== latest).map((line) => `${line.symbol}: ${endWords} ${dayOfWeekWords(line.to)}.`),
    noLine,
  ];
  return {
    notes: [...(period
      ? [`The ${period} to ${dayOfWeekWords(end)}.`, `Each line is that share's price${lines.some((line) => line.late === 'bought') ? `, from ${labels.eachOnly ? labels.buyDay : `${labels.buyDay} it`} if later` : ` over the ${period}`}.`]
      : [`${labels.bought}, to ${dayOfWeekWords(end)}.`, `Each line starts on ${labels.buyDay}.`]),
      ...(index && apart ? [`The ${INDEX} is measured from ${dayWords(index.from)}, the first day drawn.`] : [])],
    chart: {
      lines: lines.map((line) => ({ name: line.symbol, points: line.points })),
      index: index?.points ?? null,
      days: footDays(days),
      label: `${period ? `Each holding over the ${period}` : labels.eachOnly ? 'Each holding since it was bought' : 'Each holding since you bought it'}: ${lines.map((line) => `${line.symbol} ${signedPct(line.changePct)}`).join(', ')}${index ? `. The ${INDEX} ${signedPct(index.changePct)}` : ''}`,
    },
    keys: lines.map((line) => ({ name: line.symbol, value: signedPct(line.changePct) })),
    indexKey: index ? { name: INDEX, value: signedPct(index.changePct) } : null,
    facts: facts.filter((fact): fact is string => Boolean(fact)),
    open: toOpen(left),
  };
}

const DAY_MS = 86_400_000;
const dayAgo = (day: string, days: number) => new Date(Date.parse(`${day}T00:00:00Z`) - days * DAY_MS).toISOString().slice(0, 10);

/**
 * "By holding" as it will be once the daily prices are read, for the ROOM it needs and never to be shown: the same
 * names, lines and sentences, worked out by the same code from what the holdings already say (the day of each price,
 * the purchase day, the change against cost). The index's figure is made up, about as many digits as a real one.
 * Null when no holding has a dated price: how long the lines will be is then not known.
 */
export function expectedHoldingsCard(holdings: PortfolioHolding[], span: LineSpan, labels: CardLabels = YOUR_LABELS): HoldingsCard | null {
  const lastDay = new Map<string, string>();
  for (const { symbol, priceBarDay, priceSessionDate, priceAsOf } of holdings) {
    const day = priceDayOf({ symbol, priceDay: priceBarDay ?? priceSessionDate, lastUpdated: priceAsOf });
    if (day) lastDay.set(symbol, day);
  }
  const end = [...lastDay.values()].sort().pop();
  if (!end) return null;
  // Each day of the last fortnight, a day a week for the five years before it, and the days that start or end a line.
  const back = [...Array.from({ length: 14 }, (_, days) => days), ...Array.from({ length: 260 }, (_, weeks) => 14 + weeks * 7)].map((days) => dayAgo(end, days));
  const dates = [...new Set([...back, ...lastDay.values(), ...holdings.flatMap(({ purchaseDate }) => (purchaseDate ? [purchaseDate.slice(0, 10)] : []))])].filter((day) => day >= back[back.length - 1]! && day <= end).sort();
  const straight = (from: number, to: number, until: string) => {
    const read = dates.filter((day) => day <= until);
    return { dates: read, closes: read.map((_, place) => from + ((to - from) * place) / Math.max(1, read.length - 1)) };
  };
  const closes: ClosesBySymbol = {};
  for (const holding of holdings) {
    const now = holding.currentPrice > 0 ? holding.currentPrice : 100;
    closes[holding.symbol] = {
      ...straight(holding.averagePrice > 0 ? holding.averagePrice : now, now, lastDay.get(holding.symbol) ?? end),
      ...(holding.priceFinal === false ? { lastDayFinished: false } : {}),
    };
  }
  // The index closes with the US shares. With none held, its day is taken to be the newest.
  const usDay = holdings.filter((holding) => currencyOf(holding) === 'USD').flatMap(({ symbol }) => lastDay.get(symbol) ?? []).sort().pop();
  return holdingsCard(holdings, { audPerUsd: 1.5, indices: { USD: straight(50, 150, usDay ?? end), AUD: null } }, closes, span, labels);
}
