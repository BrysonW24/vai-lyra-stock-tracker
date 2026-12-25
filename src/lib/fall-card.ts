/**
 * What the "how far down from the top" cards say and draw (chart-drawdown-v3.html, approved by the founder on
 * 25 Dec 2026): everything you hold as one line, a small picture a name, and one name opened. The figures are made in
 * `@/lib/below-peak`; this turns them into words, a scale and points, and the components only place them.
 *
 * The limit is the reader's own answer and belongs to everything they hold. A name's picture draws the same line to
 * compare with, and a name past it is not a limit broken. Nothing here says what to do about a fall.
 */
import { formatCurrency, formatWholeCurrency } from '@/lib/format';
import { deepestSince, pastLimit, shareFall, spanStart, type Fall, type FallSpan, type HoldingsFall } from '@/lib/below-peak';
import type { ClosesBySymbol } from '@/lib/portfolio-lines';
import { dayWords } from '@/lib/track-record';

/** Under this many closes a year's switch would only draw the same few days: about a month. */
export const FEW_CLOSES = 20;

/** "-8.0%". A fall too small to print is "0.0%", without a minus sign. */
export const fallPct = (pct: number): string => {
  const size = Math.abs(pct).toFixed(1);
  return `${size === '0.0' ? '' : '-'}${size}%`;
};
/** "2.1%", or "under 0.1%" for a fall that would print as nothing. */
const downWords = (pct: number) => (Math.abs(pct) < 0.05 ? 'under 0.1%' : `${Math.abs(pct).toFixed(1)}%`);
/** "22%", or "under 1%". */
const worstWords = (pct: number) => (Math.abs(pct) < 0.5 ? 'under 1%' : `${Math.abs(pct).toFixed(0)}%`);
const backWords = (pct: number) => `+${pct.toFixed(1)}%`;

const yearOf = (day: string) => day.slice(0, 4);
/** "12 Dec", with its year when that is not the last day's own. */
const dayOf = (day: string, last: string) => (yearOf(day) === yearOf(last) ? dayWords(day).replace(/ \d{4}$/, '') : dayWords(day));
/** "Aug", with its year when that is not the last day's own. */
const monthOf = (day: string, last: string) => dayOf(day, last).replace(/^\d+ /, '');

/* ---- the scale and the picture ---- */

export interface FallScale {
  /** The lines under the top, as depths: 10, 20. */
  marks: number[];
  /** The depth at the foot of the picture. */
  bottom: number;
}

/** The part of the plot a deepest point may use when its label hangs under it. */
const ROOM_FOR_LABEL = 0.74;
const SCALE_STEPS = [1, 2, 10, 20, 40];

/**
 * Round lines a fall is read against, two or three of them, with room for the limit's own line and for the label
 * under the deepest point when it has one. A small fall is left looking small: 3% down is not stretched to fill the picture.
 */
export function fallScale(deepest: number, limitPct: number | null, labelled = true): FallScale {
  // A fall under 10% keeps the room either way, or a few days' small one would fill the picture.
  const room = labelled || Math.abs(deepest) < 10 ? ROOM_FOR_LABEL : 1;
  const low = Math.min(100, Math.max(Math.abs(deepest) / room, (limitPct ?? 0) * 1.15));
  const step = SCALE_STEPS.find((size) => low / size <= 3) ?? 40;
  const least = step * (step < 10 ? 3 : 2.5);
  const bottom = Math.min(100, Math.max(least, Math.ceil((low / step) * 2 - 1e-9) * (step / 2)));
  const marks: number[] = [];
  for (let depth = step; depth <= bottom; depth += step) marks.push(depth);
  return { marks, bottom };
}

export interface FallPicture extends FallScale {
  /** One a day, 0 or below. */
  depths: number[];
  /** The days along the foot, evenly spread, first and last always among them. */
  days: string[];
  /** The deepest point: its place in `depths`, and the two lines of its label. */
  worst: { at: number; day: string; pct: string } | null;
  limitPct: number | null;
}

/** Two days for a couple of weeks and three for longer, each in the fewest words that place it. Over a year, only the first needs its year. */
function footDays(days: string[]): string[] {
  const last = days[days.length - 1]!;
  const length = (Date.parse(last) - Date.parse(days[0]!)) / 86_400_000;
  const picked = length <= 14 ? [days[0]!, last] : [days[0]!, days[Math.round((days.length - 1) / 2)]!, last];
  if (length <= 92) return picked.map((day) => dayWords(day).replace(/ \d{4}$/, ''));
  return picked.map((day, place) => {
    const words = dayWords(day).replace(/^\d+ /, '');
    return place === 0 || (length > 370 && yearOf(picked[place - 1]!) !== yearOf(day)) ? words : words.replace(/ \d{4}$/, '');
  });
}

function pictureOf(fall: Fall, start: string, limitPct: number | null, pointed: boolean): FallPicture {
  const from = Math.max(0, fall.days.findIndex((day) => day >= start));
  // One day is no line: a period with a single close in it takes the one before.
  const first = Math.min(from, fall.days.length - 2);
  const days = fall.days.slice(first);
  const depths = fall.depths.slice(first);
  const deepest = Math.min(...depths);
  const at = depths.indexOf(deepest);
  return {
    ...fallScale(deepest, limitPct, pointed),
    depths,
    days: footDays(days),
    worst: pointed && deepest < 0 ? { at, day: dayWords(days[at]!), pct: fallPct(deepest) } : null,
    limitPct,
  };
}

/* ---- everything you hold ---- */

export type LimitRead =
  | { state: 'set'; pct: number }
  /** Read, and the reader has not said. The card asks. */
  | { state: 'none' }
  /** There is nowhere to keep one yet: the card does not ask for what it cannot keep. */
  | { state: 'nowhere' }
  | { state: 'unread' };

export interface FallRow {
  symbol: string;
  name: string;
  second: string;
}

export interface FallCard {
  label: string;
  value: string;
  /** The line under the figure. */
  sub: string | null;
  /** The limit it is past, said once, in place of the line. */
  past: string | null;
  /** The small line under that. */
  note: string | null;
  picture: FallPicture;
  /** False with only a few days of prices: every period would draw the same days. */
  periods: boolean;
  /** The name behind most of a fall past the limit. It opens that name. */
  most: FallRow | null;
  toGetBack: string | null;
  /** Sentences under the picture. */
  facts: string[];
  /** What a screen reader hears for the picture, a sentence at a time. */
  spoken: string[];
}

const DEEPEST_IN: Record<FallSpan, string> = {
  '6M': 'Deepest fall in six months',
  '1Y': 'Deepest fall in a year',
  '5Y': 'Deepest fall in five years',
  Held: 'Deepest fall since you bought',
};

/**
 * The name that lost most since the high. "Did most of it" is said only when it is true: at least half of the money
 * lost, and no more than all of it. With one name there is nobody to compare it with, and when two lost the same, to
 * the whole dollar shown, neither is the one: nothing is said.
 */
function mostOf(held: HoldingsFall, currency: string): FallRow | null {
  const since = held.sincePeak;
  const first = since?.names[0];
  if (!since || !first || since.names.length < 2 || first.money >= 0) return null;
  const money = (amount: number) => formatWholeCurrency(Math.abs(amount), currency);
  const next = since.names[1]!;
  if (next.money < 0 && money(next.money) === money(first.money)) return null;
  const part = since.money < 0 && first.money >= since.money;
  return {
    symbol: first.symbol,
    name: part && first.money <= since.money / 2 ? `${first.symbol} did most of it` : `${first.symbol} fell the most`,
    second: part ? `${money(first.money)} of ${money(since.money)}` : `${money(first.money)} since your peak`,
  };
}

/** Null when there is no line to draw: `held.leftOut` says why. */
export function fallCard(held: HoldingsFall, span: FallSpan, limit: LimitRead, currency: string): FallCard | null {
  const { fall } = held;
  if (!fall) return null;
  const last = fall.days[fall.days.length - 1]!;
  const limitPct = limit.state === 'set' ? limit.pct : null;
  const past = limitPct === null ? null : pastLimit(fall, limitPct);
  const facts = held.lastDayOpen ? ['The last point is today so far, not a close.'] : [];
  if (limit.state === 'nowhere') facts.push("Your own limit can't be saved yet, so none is drawn.");
  if (limit.state === 'unread') facts.push('Your limit could not be read just now, so it is not drawn.');

  const few = fall.days.length < FEW_CLOSES;
  const start = few ? fall.days[0]! : spanStart(fall, span);
  if (past && !past.until) {
    return {
      label: 'Below your peak now',
      value: fallPct(fall.now),
      sub: null,
      past: `Past your ${limitPct}% limit since ${dayOf(past.from, last)}`,
      note: null,
      picture: pictureOf(fall, start, limitPct, false),
      periods: !few,
      most: mostOf(held, currency),
      toGetBack: backWords(fall.toGetBackPct),
      facts,
      spoken: [`Your holdings are ${downWords(fall.now)} below their peak of ${dayWords(fall.peakDay)}, past your ${limitPct}% limit.`],
    };
  }
  if (few) {
    return {
      label: 'Below your peak now',
      value: fallPct(fall.now),
      sub: `${fall.days.length} days of prices so far`,
      past: null,
      note: null,
      picture: pictureOf(fall, start, null, false),
      periods: false,
      most: null,
      toGetBack: null,
      facts: ['A fall can take months to show.', held.cutShort ? `Prices before ${dayOf(fall.days[0]!, last)} were not read.` : 'This starts the day you bought your first holding.', ...facts],
      spoken: [`Your holdings are ${downWords(fall.now)} below their peak, over ${fall.days.length} days of prices.`],
    };
  }
  const deepest = deepestSince(fall, start);
  // A book bought four months ago has no year to look back on, and one older than the prices read has no "since you bought".
  const whole = start === fall.days[0];
  const label = DEEPEST_IN[whole ? (held.cutShort ? '5Y' : 'Held') : span];
  const value = fallPct(deepest?.pct ?? 0);
  const now = fall.now === 0 ? 'Now at its peak' : `Now ${downWords(fall.now)} below its peak of ${dayOf(fall.peakDay, last)}`;
  return {
    label,
    value,
    sub: limitPct !== null ? `Your limit is -${limitPct}%` : deepest ? dayWords(deepest.day) : 'At its peak throughout',
    past: null,
    note: now,
    picture: pictureOf(fall, start, limitPct, limitPct !== null),
    periods: true,
    most: null,
    toGetBack: null,
    facts,
    spoken: [`${label}: ${deepest ? `${value} on ${dayWords(deepest.day)}` : 'none'}.`, `${now}.`, ...(limitPct === null ? [] : [`Your limit is ${limitPct}%.`])],
  };
}

/** A share whose last close is this far behind has stopped being priced: where it stood then is not where it stands now. */
const STOPPED_DAYS = 31;
const stoppedBy = (fall: Fall, today: string) => Date.parse(today) - Date.parse(fall.days[fall.days.length - 1]!) > STOPPED_DAYS * 86_400_000;

/* ---- a small picture a name ---- */

export interface FallTile {
  symbol: string;
  /** Depths over the year, null before its first close. Null when no prices were read for it. */
  depths: Array<number | null> | null;
  /** "2.1% below, 11% at worst". */
  words: string;
}

export interface FallTiles {
  tiles: FallTile[];
  /** The depth at the foot of every tile. */
  bottom: number;
  /** "1 year · all on one scale · dashed is your 20%". */
  second: string;
}

/** Every name over the last year on one scale, in the order given. */
export function fallTiles(symbols: string[], closes: ClosesBySymbol, limitPct: number | null): FallTiles {
  const falls = symbols.map((symbol) => ({ symbol, fall: shareFall(closes[symbol]) }));
  const newest = falls.reduce((latest, { fall }) => (fall && fall.days[fall.days.length - 1]! > latest ? fall.days[fall.days.length - 1]! : latest), '');
  // The days of the longest year read, so a share listed part-way through it starts part-way along.
  const shown = falls.map(({ fall }) => (fall && !stoppedBy(fall, newest) ? fall.depths.slice(fall.days.findIndex((day) => day >= spanStart(fall, '1Y'))) : null));
  const length = Math.max(0, ...shown.map((depths) => depths?.length ?? 0));
  const tiles = falls.map(({ symbol, fall }, place): FallTile => {
    const depths = shown[place];
    if (fall && !depths) return { symbol, depths: null, words: `No prices since ${dayWords(fall.days[fall.days.length - 1]!)}` };
    if (!fall || !depths) return { symbol, depths: null, words: 'No past prices read' };
    const worst = Math.min(...depths);
    const now = fall.now === 0 ? 'At its peak' : `${downWords(fall.now)} below`;
    return {
      symbol,
      depths: [...Array<null>(length - depths.length).fill(null), ...depths],
      words: worst === 0 ? `${now}, no fall in a year` : `${now}, ${worstWords(worst)} at worst`,
    };
  });
  const deepest = Math.max(0, ...tiles.flatMap(({ depths }) => (depths ?? []).map((depth) => Math.abs(depth ?? 0))));
  return {
    tiles,
    bottom: Math.min(100, Math.max(deepest * 1.05, (limitPct ?? 0) * 1.5, 10)),
    second: ['1 year', 'all on one scale', limitPct === null ? null : `dashed is your ${limitPct}%`].filter(Boolean).join(' · '),
  };
}

/* ---- one name opened ---- */

export interface NameFall {
  label: string;
  value: string;
  sub: string;
  picture: FallPicture;
  periods: boolean;
  peak: { day: string; price: string };
  toGetBack: string | null;
  facts: string[];
  spoken: string[];
}

/** Null when its closes were not read. The limit is only drawn to compare with, so the words give its figure and not "your limit". */
export function nameFall(symbol: string, series: ClosesBySymbol[string], currency: string, span: FallSpan, limitPct: number | null, today: string = new Date().toISOString().slice(0, 10)): NameFall | null {
  const fall = shareFall(series);
  if (!series || !fall) return null;
  const last = fall.days[fall.days.length - 1]!;
  const few = fall.days.length < FEW_CLOSES;
  const start = few ? fall.days[0]! : spanStart(fall, span);
  const deepest = deepestSince(fall, start);
  const past = limitPct === null ? null : pastLimit(fall, limitPct);
  const crossed = past && (past.until === null || past.from >= start) ? past : null;
  const sub = few ? `${fall.days.length} days of prices so far`
    : crossed ? (crossed.until ? `It went past ${limitPct}% in ${monthOf(crossed.from, last)}` : `Past ${limitPct}% since ${dayOf(crossed.from, last)}`)
    : deepest ? `${fallPct(deepest.pct)} at worst, ${dayWords(deepest.day)}` : 'At its peak throughout';
  const value = fallPct(fall.now);
  const stopped = stoppedBy(fall, today);
  const when = stopped ? 'at its last close' : 'now';
  return {
    label: `${fall.now === 0 ? 'At its peak' : 'Below its peak'} ${when}`,
    value,
    sub,
    picture: pictureOf(fall, start, few ? null : limitPct, !few),
    periods: !few,
    peak: { day: dayWords(fall.peakDay), price: formatCurrency(series.closes[series.dates.indexOf(fall.peakDay)]!, currency) },
    toGetBack: fall.now === 0 ? null : backWords(fall.toGetBackPct),
    facts: stopped ? [`No prices since ${dayWords(last)}.`] : fall.lastDayOpen ? ['The last point is today so far, not a close.'] : [],
    spoken: [`${symbol} ${stopped ? 'was' : 'is'} ${fall.now === 0 ? 'at its peak' : `${downWords(fall.now)} below its peak of ${dayWords(fall.peakDay)}`}.`, `${sub}.`],
  };
}
