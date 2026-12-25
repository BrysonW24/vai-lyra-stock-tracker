/**
 * Where the bars go when past setups are drawn one bar each. Every figure is made up.
 */
import { describe, expect, it } from 'vitest';
import { barsLayout } from '../goal-bars';

const MOVES = [12, -18, 4, 0.2, 20, -3, 7, 9, 15];
const layout = (moves = MOVES, cost = 0.3) => barsLayout({ moves, cost, width: 300, height: 100 })!;

describe('a bar for each past setup', () => {
  it('draws every one, the worst first and the best last', () => {
    const { bars } = layout();
    expect(bars.map((bar) => bar.move)).toEqual([-18, -3, 0.2, 4, 7, 9, 12, 15, 20]);
    expect(bars.map((bar) => bar.x)).toEqual([...bars.map((bar) => bar.x)].sort((a, b) => a - b));
  });

  it('counts as risen only what is up by more than it costs, so the bars say what the count says', () => {
    const { bars } = layout();
    expect(bars.filter((bar) => bar.kind === 'rose')).toHaveLength(6);
    expect(bars.filter((bar) => bar.kind === 'fell').map((bar) => bar.move)).toEqual([-18, -3]);
    expect(bars.filter((bar) => bar.kind === 'flat').map((bar) => bar.move)).toEqual([0.2]);
  });

  it('puts a rise above the line for 0% and a fall below it, each as tall as its move', () => {
    const { bars, zero, top, bottom } = layout();
    expect([top, bottom]).toEqual([20, -18]);
    for (const bar of bars) {
      if (bar.move >= 0) expect(bar.y + bar.height).toBeCloseTo(zero);
      else expect(bar.y).toBeCloseTo(zero);
    }
    const best = bars[bars.length - 1]!;
    const worst = bars[0]!;
    expect(best.height / worst.height).toBeCloseTo(20 / 18);
    expect(best.y).toBeCloseTo(0);
    expect(worst.y + worst.height).toBeCloseTo(100);
  });

  it('keeps every bar inside the drawing, however many there are', () => {
    const many = Array.from({ length: 280 }, (_, i) => (i % 9) - 4.5);
    for (const { bars } of [layout(), layout(many), layout([5]), layout([-5]), layout([0])]) {
      for (const bar of bars) {
        expect(bar.x).toBeGreaterThanOrEqual(0);
        expect(bar.x + bar.width).toBeLessThanOrEqual(300 + 1e-9);
        expect(bar.y).toBeGreaterThanOrEqual(-1e-9);
        expect(bar.y + bar.height).toBeLessThanOrEqual(100 + 2);
        expect(bar.width).toBeGreaterThan(0);
        expect(bar.height).toBeGreaterThan(0);
      }
    }
    expect(layout(many).bars).toHaveLength(280);
  });

  it('draws nothing from nothing, or from a figure that is not a number', () => {
    expect(barsLayout({ moves: [], cost: 0.3, width: 300, height: 100 })).toBeNull();
    expect(barsLayout({ moves: [4, Number.NaN], cost: 0.3, width: 300, height: 100 })).toBeNull();
    expect(barsLayout({ moves: [4], cost: 0.3, width: 0, height: 100 })).toBeNull();
  });
});
