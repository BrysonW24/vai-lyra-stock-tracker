/**
 * What a heat map says and how it colours (chart-heat-map-v3.html), for the market's map and for Portfolio's. Pure, and
 * apart from the market's own data so a card on a phone does not load the sector table.
 */
import { DAY_NOT_KNOWN } from '@/lib/home-words';
import { formatMove, moveSide } from '@/lib/updates/flat-band';

/** What several names did together: their worth now against their worth at the close before. Names with no move are left out of both. */
export function moveTogether(names: ReadonlyArray<{ weight: number; move: number | null }>): number | null {
  let now = 0;
  let before = 0;
  for (const { weight, move } of names) {
    if (move === null) continue;
    now += weight;
    before += weight / (1 + move / 100);
  }
  return before > 0 ? (now / before - 1) * 100 : null;
}

/** "35 of 61 fell": the larger side, counted over the names with a move. Null when none has one. */
export function sideCount(names: ReadonlyArray<{ move: number | null }>): { count: number; of: number; did: 'fell' | 'rose' | 'did not move' } | null {
  const sides = names.flatMap(({ move }) => (move === null ? [] : [moveSide(move)]));
  if (sides.length === 0) return null;
  const fell = sides.filter((side) => side === 'down').length;
  const rose = sides.filter((side) => side === 'up').length;
  if (fell + rose === 0) return { count: sides.length, of: sides.length, did: 'did not move' };
  return fell >= rose ? { count: fell, of: sides.length, did: 'fell' } : { count: rose, of: sides.length, did: 'rose' };
}

/** "Together they rose 0.2%", in the figure's own rounding. */
export function togetherWords(names: ReadonlyArray<{ weight: number; move: number | null }>): string | null {
  const move = moveTogether(names);
  if (move === null) return null;
  const printed = formatMove(move);
  return printed === '0.0%' ? 'Together they did not move' : `Together they ${printed.startsWith('+') ? 'rose' : 'fell'} ${printed.slice(1)}`;
}

/** "The market today", "Technology on Wednesday", and "The market, last session" when no single day is known. */
export const titled = (name: string, when: string) => (when === 'last session' ? `${name}, last session` : `${name} ${when}`);

/** The day beside a move in a row, "Thu" for "on Thursday": at 320 the whole word leaves the ticker no room. The card's title says it in full. */
export const rowDay = (when: string) => when.replace(/^on (\w{3})\w*day$/, '$1');

/** Under a price with no move for the map's day: the day that price is from. */
export const priceFrom = (day: string | null) => (day ? `Price from ${day}` : DAY_NOT_KNOWN);

export type Shade = 'up-strong' | 'up' | 'flat' | 'down' | 'down-strong';

/** The colour follows the figure as printed: a tile that says +1.0% is solid, and one that says 0.0% is grey. */
export function shadeOf(move: number | null): Shade {
  const printed = move === null ? 0 : Number(formatMove(move).replace(/%$/, ''));
  if (printed === 0) return 'flat';
  if (printed > 0) return printed >= 1 ? 'up-strong' : 'up';
  return printed <= -1 ? 'down-strong' : 'down';
}

export const names = (count: number) => `${count} ${count === 1 ? 'name' : 'names'}`;

/** What the map leaves out or greys, a sentence a line. */
export function missingLines(shown: ReadonlyArray<{ move: number | null }>, unsized: number): string[] {
  const noMove = shown.filter((name) => name.move === null).length;
  return [
    ...(noMove ? [`${names(noMove)} ${noMove === 1 ? 'has' : 'have'} no price yet`] : []),
    ...(unsized ? [`${unsized} not sized: no company value`] : []),
  ];
}

const COUNT_WORDS = ['none', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
/** "Smaller four", the heading of the sectors that share one box on a laptop. */
export const smallerSectors = (count: number) => `Smaller ${COUNT_WORDS[count] ?? count}`;

/** "Prices: Yahoo Finance, Wed close", from the prices' own day. */
export const priceSource = ({ day, open }: { day: string | null; open: boolean }) => `Prices: Yahoo Finance${day ? `, ${open ? 'session open' : `${day.split(' ')[0]} close`}` : ''}`;
