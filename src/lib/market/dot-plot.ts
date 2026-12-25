/**
 * What the dots say and where their names go (chart-scatter-v3.html). Pure, and apart from the sums in stock-dots.ts,
 * which read company figures on the server: this half goes to the phone.
 */
import { formatMove } from '@/lib/updates/flat-band';

export interface DotName {
  symbol: string;
  /** Percent over three months, or null when it is not known. */
  move: number | null;
  /** The price for each $1 of a year's profit. Null for a loss and for a figure that is not known. */
  cost: number | null;
  /** What it lost a share over the year, in US dollars, for a name with no profit. */
  lost?: number;
  /** Why it is not on the chart, for a name with a figure missing. */
  why?: string;
}

export interface Dot extends DotName {
  move: number;
  cost: number;
  /** Percent of the chart from its left edge and from its top. */
  left: number;
  top: number;
}

export interface Scale {
  start: number;
  end: number;
  ticks: number[];
}

export interface StockDots {
  /** Every name in the scan. */
  total: number;
  /** Cheapest for each $1 of profit first. */
  dots: Dot[];
  /** Past an end of the scales. */
  off: DotName[];
  loss: DotName[];
  missing: DotName[];
  /** The middle price for each $1 of profit, over every name that made one. Null with too few to say. */
  middle: number | null;
  /** Rose, and cost less than the middle name. The largest rise first. */
  corner: DotName[];
  /** How many of those rose past the top of the chart. */
  above: number;
  cost: Scale;
  move: Scale;
}

/** "+44%", and a decimal where a whole number would print a real move as 0. */
export const wholeMove = (move: number) => (Math.abs(move) < 0.95 ? formatMove(move) : `${move > 0 ? '+' : '-'}${Math.round(Math.abs(move)).toLocaleString('en-US')}%`);
/** "$19", and "under $1" rather than "$0". */
export const wholeDollars = (value: number) => (value < 0.5 ? 'under $1' : `$${Math.round(value).toLocaleString('en-US')}`);

/** "+44% in 3 months · $19 per $1 of profit", the line under a name's symbol. */
export function measures({ move, cost, lost }: DotName): string {
  return [
    move === null ? '3-month move not known' : `${wholeMove(move)} in 3 months`,
    ...(cost !== null ? [`${wholeDollars(cost)} per $1 of profit`] : lost !== undefined ? [`lost US$${lost.toFixed(2)} a share`] : []),
  ].join(' · ');
}

/** What "Off the chart" means here, a line each: "Over $70", "Past +60%". */
export function offWords({ off, cost, move }: Pick<StockDots, 'off' | 'cost' | 'move'>): string[] {
  const here = off.filter((name) => name.cost! <= cost.end && name.move !== null);
  return [
    ...(off.some((name) => name.cost! > cost.end) ? [`Over ${wholeDollars(cost.end)}`] : []),
    ...(here.some((name) => name.move! > move.end) ? [`Past ${wholeMove(move.end)}`] : []),
    ...(here.some((name) => name.move! < move.start) ? [`Past ${wholeMove(move.start)}`] : []),
  ];
}

export interface Size {
  width: number;
  height: number;
}

/** A finger's width: the nearest dot within this many points of a press is the one meant. */
export const REACH = 22;

export function nearestDot(dots: readonly Dot[], press: { x: number; y: number }, size: Size): Dot | null {
  let best: { dot: Dot; far: number } | null = null;
  for (const dot of dots) {
    const far = Math.hypot((dot.left / 100) * size.width - press.x, (dot.top / 100) * size.height - press.y);
    if (far <= REACH && (!best || far < best.far)) best = { dot, far };
  }
  return best?.dot ?? null;
}

export type Side = 'right' | 'left' | 'below' | 'above';
export interface DotLabel {
  symbol: string;
  side: Side;
}
interface Box {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}
const LETTER = 8.5;
const LINE = 16;
const meet = (a: Box, b: Box) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

/**
 * Which dots carry their symbol, and on which side, so no word sits on a dot, on another word or on the middle line. The
 * pressed one first, then the ones held, then the ones furthest from any other.
 */
export function dotLabels(dots: readonly Dot[], size: Size, { most, held, picked, middle }: { most: number; held: ReadonlySet<string>; picked: string | null; middle: number | null }): DotLabel[] {
  const spots = dots.map((dot) => ({ symbol: dot.symbol, x: (dot.left / 100) * size.width, y: (dot.top / 100) * size.height }));
  const alone = new Map(spots.map((spot) => [spot.symbol, Math.min(...spots.filter((other) => other !== spot).map((other) => Math.hypot(other.x - spot.x, other.y - spot.y)))]));
  const rank = (symbol: string) => (symbol === picked ? 0 : held.has(symbol) ? 1 : 2);
  const order = [...spots].sort((a, b) => rank(a.symbol) - rank(b.symbol) || alone.get(b.symbol)! - alone.get(a.symbol)! || a.symbol.localeCompare(b.symbol));
  const line = middle === null ? null : (middle / 100) * size.width;
  const placed: Array<DotLabel & { box: Box }> = [];
  let others = 0;
  for (const spot of order) {
    const kind = rank(spot.symbol);
    if (kind === 2 && (others >= most || alone.get(spot.symbol)! < REACH)) continue;
    const wide = spot.symbol.length * LETTER;
    const half = LINE / 2;
    const at: Record<Side, Box> = {
      right: { x0: spot.x + 10, x1: spot.x + 10 + wide, y0: spot.y - half, y1: spot.y + half },
      left: { x0: spot.x - 11 - wide, x1: spot.x - 11, y0: spot.y - half, y1: spot.y + half },
      below: { x0: spot.x - wide / 2, x1: spot.x + wide / 2, y0: spot.y + 8, y1: spot.y + 8 + LINE },
      above: { x0: spot.x - wide / 2, x1: spot.x + wide / 2, y0: spot.y - 8 - LINE, y1: spot.y - 8 },
    };
    const fits = (Object.keys(at) as Side[]).filter((side) => at[side].x0 >= 0 && at[side].x1 <= size.width && at[side].y0 >= 0 && at[side].y1 <= size.height);
    const free = fits.find((side) => {
      const box = at[side];
      if (line !== null && box.x0 < line + 2 && box.x1 > line - 2) return false;
      if (placed.some((other) => meet(other.box, box))) return false;
      return spots.every((other) => other === spot || !meet({ x0: other.x - 6, x1: other.x + 6, y0: other.y - 6, y1: other.y + 6 }, box));
    });
    // The pressed one is always named, over a neighbour if it must be.
    const side = free ?? (kind === 0 ? fits[0] : undefined);
    if (!side) continue;
    placed.push({ symbol: spot.symbol, side, box: at[side] });
    if (kind === 2) others += 1;
  }
  return placed.map(({ symbol, side }) => ({ symbol, side }));
}

/** How wide each letter of a symbol is at 14 points, rounded up from the widest measured in Apple's font, Verdana, Arial and Tahoma. */
const WIDTHS: Array<[string, number]> = [['I.', 6], ['-', 7], ['J', 8], ['FLT0123456789', 9], ['ABEKPSVXYZ', 10], ['CDGHNRU', 11], ['OQ', 12], ['MW', 14]];
const symbolWidth = (symbol: string) => [...symbol].reduce((sum, letter) => sum + (WIDTHS.find(([letters]) => letters.includes(letter))?.[1] ?? 14), 0);
const MORE = 42;

/** How many of a strip's names fit on one line. When they do not all fit, room is kept for the "9 more" at its end. */
export function chipsThatFit(symbols: readonly string[], width: number, side = 16): number {
  const chip = (words: number) => Math.max(44, 2 * side + 2 + words);
  const upToCount = (count: number, end: number) => symbols.slice(0, count).reduce((sum, symbol) => sum + chip(symbolWidth(symbol)) + 8, 0) - 8 + end;
  if (upToCount(symbols.length, 0) <= width) return symbols.length;
  for (let count = symbols.length - 1; count > 0; count -= 1) if (upToCount(count, 8 + chip(symbolWidth(`${symbols.length - count}`) + MORE)) <= width) return count;
  return 0;
}
