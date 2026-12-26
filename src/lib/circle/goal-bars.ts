/**
 * Where each bar goes when past setups are drawn one bar each, the worst first. Only arithmetic: the picture
 * sent to Telegram and any screen that draws the same bars share it, so the two can never disagree.
 */

export interface BarsInput {
  /** Each setup's move in percent. Any order. */
  moves: number[];
  /** A move above this, in percent, counts as having risen: the cost of a round trip. */
  cost: number;
  width: number;
  height: number;
}

/** "rose" is above the cost, "fell" is below nothing, "flat" is between the two: up, but not by more than it costs. */
export type SetupKind = 'rose' | 'fell' | 'flat';
export const setupKind = (move: number, cost: number): SetupKind => (move > cost ? 'rose' : move < 0 ? 'fell' : 'flat');

export interface Bar {
  x: number;
  y: number;
  width: number;
  height: number;
  kind: SetupKind;
  move: number;
}

export interface BarsLayout {
  bars: Bar[];
  /** How far down the line for 0% sits. */
  zero: number;
  /** The figures at the top and the bottom of the scale, in percent. */
  top: number;
  bottom: number;
}

/** The widest a bar gets, so that two setups are not drawn as two walls. */
const WIDEST = 0.12;

/** Null when there is nothing that can be drawn. */
export function barsLayout({ moves, cost, width, height }: BarsInput): BarsLayout | null {
  if (!moves.length || !moves.every(Number.isFinite) || !Number.isFinite(cost) || !(width > 0) || !(height > 0)) return null;
  const sorted = [...moves].sort((a, b) => a - b);
  const top = Math.max(sorted[sorted.length - 1]!, 0);
  const bottom = Math.min(sorted[0]!, 0);
  // Every move was 0%: the scale still needs a height.
  const span = top - bottom || 1;
  const zero = (top / span) * height;
  const slot = width / sorted.length;
  const gap = slot >= 6 ? Math.min(slot * 0.25, 4) : 0;
  const barWidth = Math.min(slot - gap, width * WIDEST);
  const bars = sorted.map((move, i): Bar => {
    // A bar of no height cannot be seen, so the smallest move still shows as a sliver on its own side of the line.
    const tall = Math.max((Math.abs(move) / span) * height, Math.min(1, height / 50));
    return {
      x: i * slot + (slot - barWidth) / 2,
      y: move >= 0 ? Math.max(0, zero - tall) : zero,
      width: barWidth,
      height: tall,
      kind: setupKind(move, cost),
      move,
    };
  });
  return { bars, zero, top, bottom };
}
