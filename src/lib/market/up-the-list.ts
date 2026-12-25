import { dateWords } from '@/lib/date-words';
import { dayLabel } from '@/lib/local-day';

/**
 * What changed in the Radar's top eight over five closes (chart-options-4-5-6, option 6). The order is the Radar's
 * own: score, highest first, and by ticker where two names are level. Pure: the scores come in, places go out.
 *
 * A name is placed only when it has a score on every one of the five days. One with a day missing would look as if it
 * had left the eight, so it is left out and named.
 */
export const TOP = 8;
export const CLOSES = 5;
/** Under this share of the Radar's names scored on all five days, its top eight is not known. */
export const COVER = 0.8;

export interface DayScore {
  day: string;
  score: number;
}

export interface ListName {
  symbol: string;
  /** Its place at each close, 1 to 8, oldest first; null on a day it was not in the eight. */
  places: Array<number | null>;
  /** Its score at the last close, for a name still in the eight. */
  score: number | null;
  /** The one name that climbed most, the highest name that is new, or neither. */
  part: 'climbed' | 'new' | 'other';
}

export interface UpTheList {
  days: string[];
  names: ListName[];
  /** The answer, a sentence to a line. */
  answer: string[];
  climbed: string | null;
  joined: string | null;
  /** What a screen reader hears in place of the chart. */
  label: string;
  /** Names with no score on one of the days. */
  leftOut: string[];
}

const ORDER = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth'];
const nth = (place: number) => ORDER[place - 1]!;
const parts = (day: string) => dateWords(new Date(`${day}T12:00:00Z`), 'UTC')!;
const weekday = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString('en-AU', { weekday: 'long', timeZone: 'UTC' });

/** "17 to 23 Dec", or "30 Dec to 6 Jan" across a month's end. With `named`, "Thu 17 to Wed 23 Dec". */
export function spanWords(days: string[], named = false): string {
  const [from, to] = [parts(days[0]!), parts(days.at(-1)!)];
  const start = `${named ? `${from.weekday} ` : ''}${from.day}${from.month === to.month ? '' : ` ${from.month}`}`;
  return `${start} to ${named ? dayLabel(days.at(-1)!) : `${to.day} ${to.month}`}`;
}

/** The day of the month, for the head of each column. */
export const dayNumber = (day: string) => String(Number(day.slice(8)));

/** Null when there are not five closes, or too few of the names have a score on all of them. */
export function upTheList(scores: ReadonlyArray<{ symbol: string; days: readonly DayScore[] }>): UpTheList | null {
  const held = new Map<string, number>();
  for (const { days } of scores) for (const { day } of days) held.set(day, (held.get(day) ?? 0) + 1);
  // A close is one most of the names have, so one name's stray day is never a column.
  const days = [...held].filter(([, names]) => names > scores.length / 2).map(([day]) => day).sort().slice(-CLOSES);
  if (days.length < CLOSES) return null;

  const placed: Array<{ symbol: string; at: number[] }> = [];
  const leftOut: string[] = [];
  for (const { symbol, days: own } of scores) {
    const at = days.map((day) => own.find((one) => one.day === day)?.score);
    if (at.every((score): score is number => typeof score === 'number' && Number.isFinite(score))) placed.push({ symbol, at });
    else leftOut.push(symbol);
  }
  if (placed.length < TOP || placed.length < COVER * scores.length) return null;

  const eights = days.map((_, i) =>
    [...placed].sort((a, b) => b.at[i]! - a.at[i]! || a.symbol.localeCompare(b.symbol)).slice(0, TOP).map(({ symbol }) => symbol));
  const place = (symbol: string, i: number) => eights[i]!.indexOf(symbol) + 1 || null;
  const last = CLOSES - 1;
  const now = eights[last]!;

  const climbs = now.flatMap((symbol) => {
    const from = place(symbol, 0);
    return from && from > place(symbol, last)! ? [{ symbol, by: from - place(symbol, last)! }] : [];
  });
  // The list is in today's order, so of two that climbed as far the higher one is named.
  const climbed = climbs.sort((a, b) => b.by - a.by)[0]?.symbol ?? null;
  const joined = now.find((symbol) => !eights[0]!.includes(symbol)) ?? null;
  /** The first day of the run a name in today's eight is on. */
  const since = (symbol: string) => {
    let i = last;
    while (i > 0 && place(symbol, i - 1)) i -= 1;
    return days[i]!;
  };

  const answer = [
    ...(climbed ? [`${climbed} climbed from ${nth(place(climbed, 0)!)} to ${nth(place(climbed, last)!)}.`] : []),
    ...(joined ? [`${joined} is new since ${weekday(since(joined))}.`] : []),
  ];
  // With no one new and no one higher, every name is where it was.
  if (answer.length === 0) answer.push(`The same eight names, in the same order, as ${dayLabel(days[0]!)}.`);

  const seen = [...new Set(eights.flat())];
  const names = seen.map((symbol): ListName => ({
    symbol,
    places: days.map((_, i) => place(symbol, i)),
    score: now.includes(symbol) ? placed.find((one) => one.symbol === symbol)!.at[last]! : null,
    part: symbol === climbed ? 'climbed' : symbol === joined ? 'new' : 'other',
  }));
  const gone = names.filter(({ score }) => score === null).map(({ symbol, places }) => `${symbol} left after ${weekday(days.filter((_, i) => places[i] !== null).at(-1)!)}.`);
  const others = now.filter((symbol) => symbol !== joined && !eights[0]!.includes(symbol)).map((symbol) => `${symbol} is new since ${weekday(since(symbol))}.`);
  return {
    days,
    names,
    answer,
    climbed: climbed && `${nth(place(climbed, 0)!)} to ${nth(place(climbed, last)!)}`,
    joined: joined && `new on ${parts(since(joined)).weekday}`,
    label: [
      `The Radar's top eight at the ${dayLabel(days[last]!)} close, with each score: ${now.map((symbol, i) => `${i + 1} ${symbol} ${names.find((one) => one.symbol === symbol)!.score}`).join(', ')}.`,
      ...answer, ...others, ...gone,
    ].join(' '),
    leftOut,
  };
}
