// @vitest-environment jsdom
/** Small lines in one card share a scale (the founder's yes, 25 Dec 2026). */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { HoldingTiles, Spark, lineRangeWords, oneScale, percentFromStart, type HoldingTile } from '@/components/ScreenKitCharts';

afterEach(cleanup);

/** How far down its own picture a line ends, from its drawn path: 4 is the top and 96 the foot. */
const endsAt = (path: Element) => Number(path.getAttribute('d')!.split(' ').at(-1));

describe('oneScale', () => {
  it.each([
    ['the drawing', [[0, 24], [0, -7]], '-10% to +30%'],
    ['rises only', [[0, 2], [0, 18]], '0% to +20%'],
    ['falls only', [[0, -2], [0, -18]], '-20% to 0%'],
    ['ends already round', [[0, 20], [0, -10]], '-10% to +20%'],
    ['a move under 1%', [[0, 0.3], [0, 0.4]], '0% to +1%'],
    ['one far past the rest', [[0, 3800], [0, 3]], '0% to +4000%'],
  ])('ends on round figures past every line: %s', (_, lines, words) => {
    const range = oneScale(lines)!;
    expect(lineRangeWords(range)).toBe(words);
    expect(range.low).toBeLessThanOrEqual(Math.min(...lines.flat()));
    expect(range.high).toBeGreaterThanOrEqual(Math.max(...lines.flat()));
  });

  it('has nothing to say with fewer than two lines, or where none moved', () => {
    expect(oneScale([[0, 5]])).toBeNull();
    expect(oneScale([[0, 5], undefined, [null, 3], []])).toBeNull();
    expect(oneScale([[0, 0], [0, 0]])).toBeNull();
  });
});

describe('percentFromStart', () => {
  it('counts from the first price there is, and leaves a day with none empty', () => {
    expect(percentFromStart([null, 50, null, 75])).toEqual([null, 0, null, 50]);
    expect(percentFromStart([null, null])).toEqual([null, null]);
  });
});

describe('Spark on its card\'s scale', () => {
  it('draws twice the move twice as tall, from a dashed line at one height', () => {
    const range = { low: -10, high: 30 };
    const { container } = render(<><Spark values={[0, 10]} range={range} /><Spark values={[0, 20]} range={range} /></>);
    const starts = [...container.querySelectorAll('[data-start]')].map((line) => Number(line.getAttribute('y1')));
    const [small, large] = [...container.querySelectorAll('[data-line]')].map(endsAt);
    expect(starts).toEqual([73, 73]);
    expect(73 - small!).toBeCloseTo(23, 1);
    expect(73 - large!).toBeCloseTo(46, 1);
  });
});

describe('HoldingTiles on one scale', () => {
  const tile = (symbol: string, values?: number[]): HoldingTile => ({ symbol, since: '+1.0%', sinceTone: 'up', price: '$1.00', slot: 0, values });
  it('draws the holding that went further taller, and names the scale once', () => {
    render(<HoldingTiles label="Holdings" tiles={[tile('EXA', [0, 2]), tile('EXB', [0, 20]), tile('EXC')]} />);
    const [near, far] = [...screen.getByRole('list').querySelectorAll('[data-line]')].map(endsAt);
    expect(near!).toBeGreaterThan(far! + 60);
    expect(screen.getAllByText('Every chart runs from 0% to +20%.')).toHaveLength(1);
  });

  it('keeps one line alone at its own height, with no scale to name', () => {
    const { container } = render(<HoldingTiles label="Holdings" tiles={[tile('EXA', [0, 2]), tile('EXC')]} />);
    expect(endsAt(container.querySelector('[data-line]')!)).toBe(4);
    expect(container.querySelector('[data-line-range]')).toBeNull();
  });
});
