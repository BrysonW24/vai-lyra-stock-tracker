// @vitest-environment jsdom
/** One amount of money put two ways (index-fund-or-stocks-b-v3.html): neither side is coloured, and every bar shares one nought. */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { AgainstIndexChart } from '@/components/ScreenKitCharts';
import { MoneyPairChart, PairFigures, PairRows, axisMoney, signedWhole } from '@/components/ScreenKitPair';

afterEach(cleanup);

const TONES = /(positive|negative)/;
const bar = (row: Element, side: string) => {
  const { left, width } = (row.querySelector(`[data-bar="${side}"]`) as HTMLElement).style;
  return { left: parseFloat(left), width: parseFloat(width) };
};

describe('money in few letters', () => {
  it('is short at a chart edge and whole in a figure', () => {
    expect([0, -500, 2500, 12_000, 1_250_000].map((value) => axisMoney(value, 'AUD'))).toEqual(['A$0', '-A$500', 'A$2.5k', 'A$12k', 'A$1.25m']);
    expect(axisMoney(2500, 'USD')).toBe('US$2.5k');
    expect([1092.4, -230.6, 0.2, -0.2].map((value) => signedWhole(value, 'AUD'))).toEqual(['+A$1,092', '-A$231', 'A$0', 'A$0']);
  });
});

describe('the two lines', () => {
  const draw = (own: number[], other: number[]) => render(<MoneyPairChart own={own} other={other} days={['10 Feb 2025', '22 Dec 2026']} currency="AUD" label="Two lines" marks={[{ at: 0, kind: 'buy' }]} />);

  it('are drawn with nothing green or red between them', () => {
    const { container } = draw([0, 300, -200, 1092], [0, 250, 100, 1290]);
    expect(container.querySelectorAll('[data-line]')).toHaveLength(2);
    expect(container.querySelector('[data-wash]')).toBeNull();
    expect(container.innerHTML).not.toMatch(TONES);
    expect(screen.getByRole('img', { name: 'Two lines' })).toBeTruthy();
    expect(screen.getByText('Bought')).toBeTruthy();
  });

  it('keep round gridlines for large amounts', () => {
    draw([0, 9000, 15_400], [0, 5000, 12_000]);
    for (const mark of ['A$0', 'A$5k', 'A$10k', 'A$15k']) expect(screen.getByText(mark)).toBeTruthy();
  });

  it('leave the wash as it was on every other card', () => {
    const { container } = render(<AgainstIndexChart own={[0, 2, 4]} index={[0, 1, 3]} label="Washed" />);
    expect(container.querySelectorAll('[data-wash]')).toHaveLength(2);
  });
});

describe('the figures and the rows', () => {
  it('give both sides one size and no colour', () => {
    const { container } = render(<PairFigures own={{ name: 'Yours', value: '+20.2%', money: '+A$1,092' }} other={{ name: 'Fund', value: '-3.0%', money: '-A$90' }} drawn="line" />);
    expect(screen.getByText('+20.2%').className).toBe(screen.getByText('-3.0%').className);
    expect(container.innerHTML).not.toMatch(TONES);
  });

  it('mark the other side as it is drawn below: dashed over the lines, hollow over the bars', () => {
    for (const [drawn, mark] of [['line', 'dashed'], ['bars', 'hollow']] as const) {
      const { container, unmount } = render(<PairFigures drawn={drawn} own={{ name: 'Yours', value: '+1.0%', money: '+A$10' }} other={{ name: 'Fund', value: '+2.0%', money: '+A$20' }} />);
      expect([...container.querySelectorAll('[data-mark]')].map((el) => el.getAttribute('data-mark'))).toEqual(['solid', mark]);
      unmount();
    }
  });

  it('draw every bar from one nought, a loss to its left', () => {
    const { container } = render(<ul><PairRows own="Yours" other="The fund" rows={[
      { symbol: 'EXA', own: 300, other: 100, ownText: '+A$300', otherText: '+A$100' },
      { symbol: 'EXB', note: 'Sold', own: -100, other: 200, ownText: '-A$100', otherText: '+A$200' },
    ]} /></ul>);
    const [first, second] = [...container.querySelectorAll('[data-pair-row]')] as [Element, Element];
    // From -100 to 300: nought is a quarter of the way along.
    expect(bar(first, 'own')).toEqual({ left: 25, width: 75 });
    expect(bar(first, 'other')).toEqual({ left: 25, width: 25 });
    expect(bar(second, 'own')).toEqual({ left: 0, width: 25 });
    expect(bar(second, 'other')).toEqual({ left: 25, width: 50 });
    expect(second.textContent).toContain('Sold');
    expect(second.textContent).toContain('Yours: -A$100');
    expect(container.innerHTML).not.toMatch(TONES);
  });
});
