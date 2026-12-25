/**
 * Where every scanned name sits on one percent line for its day's move (the Movers strip, kit-charts-lyra-draw-1-v3.html).
 * Pure, so each place can be checked by hand.
 *
 * Every name is one dot, and every name is counted: the ones with no move read are said in words, never drawn at 0.
 */
import { dayMove } from '@/lib/day-move';
import { moveSession, sharedSession } from '@/lib/home-words';
import { dayLabel } from '@/lib/local-day';
import { priceSource } from '@/lib/market/heat-words';
import { formatMove, moveSide, type MoveSide } from '@/lib/updates/flat-band';
import type { SignalRow } from '@/types/scanner';

/** Under this many names a list says it better than a shape. */
export const ENOUGH_NAMES = 20;
/** Columns on each side of nought. */
const COLUMNS = 24;
/** What each end of the line may stand at, in percent. */
const ENDS = [1, 2, 3, 4, 6, 8, 10, 20, 30, 40, 60, 80, 100];

export interface Mover {
  symbol: string;
  /** Percent. */
  move: number;
}

export interface MoverDot extends Mover {
  /** Percent of the line from its left end. */
  left: number;
  /** Its place in its column, 0 at the line. */
  up: number;
  side: MoveSide;
}

export interface MoversStrip {
  total: number;
  up: number;
  down: number;
  flat: number;
  /** Scanned names whose move was not read. */
  unread: number;
  dots: MoverDot[];
  /** The line runs from minus this to plus this, in percent. */
  end: number;
  /** Past an end of the line, so drawn at it. The largest move first. */
  past: Mover[];
  middle: number;
  middleAt: number;
  /** Names in the tallest column. */
  tallest: number;
}

/** The first end that holds every move, unless a few far ones would squash the rest: then the one that holds 19 in 20. */
function endFor(moves: readonly Mover[]): number {
  const sizes = moves.map(({ move }) => Math.abs(move)).sort((a, b) => a - b);
  const most = sizes[Math.ceil(sizes.length * 0.95) - 1]!;
  const reach = (size: number) => ENDS.find((end) => end >= size) ?? ENDS.at(-1)!;
  return reach(sizes.at(-1)!) > 2 * reach(most) ? reach(most) : reach(sizes.at(-1)!);
}

const middleOf = (moves: readonly Mover[]) => {
  const sorted = moves.map(({ move }) => move).sort((a, b) => a - b);
  const half = sorted.length / 2;
  return sorted.length % 2 ? sorted[Math.floor(half)]! : (sorted[half - 1]! + sorted[half]!) / 2;
};

/** The strip, or null with too few names to have a shape. `own` go on top of their columns, where a ring can be seen. */
export function moversStrip(signals: readonly SignalRow[], own: ReadonlySet<string>): MoversStrip | null {
  const real = signals.filter((signal) => !signal.sample);
  const movers = real.flatMap((signal): Mover[] => {
    const read = dayMove(signal.symbol, { signal });
    return read ? [{ symbol: signal.symbol, move: read.pct }] : [];
  });
  if (movers.length < ENOUGH_NAMES) return null;

  const end = endFor(movers);
  const at = (move: number) => 50 + (Math.max(-end, Math.min(end, move)) / end) * 50;
  const heights = new Map<number, number>();
  const dots = [...movers]
    .sort((a, b) => Number(own.has(a.symbol)) - Number(own.has(b.symbol)) || a.symbol.localeCompare(b.symbol))
    .map((mover): MoverDot => {
      const side = moveSide(mover.move);
      const nearest = Math.min(COLUMNS, Math.max(1, Math.round((Math.abs(mover.move) / end) * COLUMNS)));
      // A name that rose is never drawn on the nought line, however little it rose: its side is what says which way.
      const column = side === 'flat' ? 0 : side === 'up' ? nearest : -nearest;
      const up = heights.get(column) ?? 0;
      heights.set(column, up + 1);
      return { ...mover, side, up, left: 50 + (column / COLUMNS) * 50 };
    });
  const count = (side: MoveSide) => dots.filter((dot) => dot.side === side).length;
  const middle = middleOf(movers);
  return {
    total: real.length,
    up: count('up'),
    down: count('down'),
    flat: count('flat'),
    unread: real.length - movers.length,
    dots,
    end,
    past: movers.filter(({ move }) => Math.abs(move) > end).sort((a, b) => Math.abs(b.move) - Math.abs(a.move)),
    middle,
    middleAt: at(middle),
    tallest: Math.max(...heights.values()),
  };
}

export interface OwnLabel {
  symbol: string;
  left: number;
  up: number;
  /** 0 is the upper of the two lines names are written on. */
  row: 0 | 1;
  from: 'middle' | 'start' | 'end';
}

/** The line at its narrowest, a 320 wide phone. A wider one only moves names further apart. */
const NARROWEST = 236;
/** The widest letter of a symbol at 12 points semibold. */
const LETTER = 10;
const GAP = 5;

/** Which of the reader's names can be written over their dots with nothing touching, the largest move first. One a column. */
export function ownLabels(dots: readonly MoverDot[], own: ReadonlySet<string>): OwnLabel[] {
  const mine = dots.filter((dot) => own.has(dot.symbol)).sort((a, b) => Math.abs(b.move) - Math.abs(a.move) || a.symbol.localeCompare(b.symbol));
  const placed: Array<OwnLabel & { x: number; x0: number; x1: number }> = [];
  for (const dot of mine) {
    if (placed.some((other) => other.left === dot.left)) continue;
    const x = (dot.left / 100) * NARROWEST;
    const wide = dot.symbol.length * LETTER;
    const from = x - wide / 2 < 0 ? 'start' : x + wide / 2 > NARROWEST ? 'end' : 'middle';
    const x0 = from === 'start' ? x : from === 'end' ? x - wide : x - wide / 2;
    const x1 = x0 + wide;
    const clear = (row: 0 | 1) => placed.every((other) => {
      if (other.row === row) return x1 + GAP <= other.x0 || other.x1 + GAP <= x0;
      // A name on the upper line drops its line past the lower one, so the two may not cross.
      return row === 0 ? x <= other.x0 - 2 || x >= other.x1 + 2 : other.x <= x0 - 2 || other.x >= x1 + 2;
    });
    const row = clear(1) ? 1 : clear(0) ? 0 : null;
    if (row !== null) placed.push({ symbol: dot.symbol, left: dot.left, up: dot.up, row, from, x, x0, x1 });
  }
  return placed.map(({ symbol, left, up, row, from }) => ({ symbol, left, up: Math.max(up, ...dots.filter((dot) => dot.left === left).map((dot) => dot.up)), row, from }));
}

/** The day the moves are from, over the strip, and the source line under it. No day is named when the names are from different ones. */
export function moversWords(signals: readonly SignalRow[]): { day: string; source: string } {
  const real = signals.filter((signal) => !signal.sample);
  const shared = sharedSession(real);
  const day = shared ? dayLabel(moveSession(real[0]!)!.day) : null;
  return {
    day: shared ? `${day}${shared.open ? ', session open' : ' close'}` : "each name's last session",
    source: shared ? priceSource({ day, open: shared.open }) : "Prices: Yahoo Finance, each name's last price",
  };
}

/** "SMCI +28.1% is past the end, so its dot is at the edge." */
export function pastWords(past: readonly Mover[]): string | null {
  if (past.length === 0) return null;
  const named = past.slice(0, 3).map(({ symbol, move }) => `${symbol} ${formatMove(move)}`);
  const more = past.length - named.length;
  const list = more ? `${named.join(', ')} and ${more} more` : named.length > 1 ? `${named.slice(0, -1).join(', ')} and ${named.at(-1)}` : named[0]!;
  return past.length === 1 ? `${list} is past the end, so its dot is at the edge.` : `${list} are past the ends, so their dots are at the edge.`;
}
