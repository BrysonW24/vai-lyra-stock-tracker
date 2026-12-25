// @vitest-environment jsdom
/** The kit's payoff line and band (kit-charts-payoff-and-band-lyra-draw-7-v3.html): where nought is crossed, what is shaded, and where the words go. */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { BandChart, PayoffChart, breakEvens, type BandNote, type PayoffPoint } from '@/components/ScreenKitShaded';

afterEach(cleanup);

const price = (value: number) => `$${value}`;
const result = (value: number) => (value === 0 ? '$0' : `${value > 0 ? '+' : '-'}$${Math.abs(value)}`);
const says = (box: HTMLElement, mark: string) => [...box.querySelectorAll(`[${mark}]`)].map((node) => node.textContent);
const one = (box: HTMLElement, mark: string) => box.querySelector<HTMLElement>(mark)!;
const top = (node: HTMLElement) => parseFloat(node.style.top);

const call: PayoffPoint[] = [{ price: 40, result: -3 }, { price: 50, result: -3 }, { price: 64, result: 11 }];
const put: PayoffPoint[] = [{ price: 20, result: 27 }, { price: 50, result: -3, says: 'Strike $50' }, { price: 80, result: -3 }];
const short: PayoffPoint[] = [{ price: 0, result: 50 }, { price: 140, result: -90 }];

describe('breakEvens', () => {
  it('finds where each kind of trade crosses nought', () => {
    expect(breakEvens(call)).toEqual([53]);
    expect(breakEvens(put)).toEqual([47]);
    expect(breakEvens(short)).toEqual([50]);
    expect(breakEvens([{ price: 30, result: 10 }, { price: 50, result: -10 }, { price: 70, result: 10 }])).toEqual([40, 60]);
  });

  it('counts a corner on nought once, and not one that only touches it', () => {
    expect(breakEvens([{ price: 10, result: -5 }, { price: 20, result: 0 }, { price: 30, result: 5 }])).toEqual([20]);
    expect(breakEvens([{ price: 10, result: -5 }, { price: 20, result: 0 }, { price: 30, result: -5 }])).toEqual([]);
  });

  it('does not count a line that only runs along nought', () => {
    expect(breakEvens([{ price: 10, result: 0 }, { price: 20, result: 0 }])).toEqual([]);
    expect(breakEvens([{ price: 10, result: 0 }, { price: 20, result: 0 }, { price: 30, result: 5 }])).toEqual([]);
  });
});

describe('PayoffChart', () => {
  it('draws a bought call as the drawing does', () => {
    const { container } = render(<PayoffChart label="A $50 call bought for $3" points={call} format={price} result={result} marks={[8, 0, -3]} gain="Gain grows" lose="Most it can lose: $3" across="Share price on the end date" />);
    expect(screen.getByRole('img', { name: 'A $50 call bought for $3' })).toBeTruthy();
    expect(says(container, 'data-shaded-word')).toEqual(['Gain grows', 'Break even, $53', 'Most it can lose: $3']);
    expect(says(container, 'data-scale').sort()).toEqual(['$0', '+$8', '-$3'].sort());
    expect(says(container, 'data-foot-word').sort()).toEqual(['$40', '$50', '$64', 'Share price on the end date'].sort());
    expect(container.querySelectorAll('[data-drop]')).toHaveLength(1);
    // The break-even's words sit over nought, on the side where the line is under it.
    const words = one(container, '[data-shaded-word="even"]');
    expect(top(words)).toBeLessThan(top(one(container, '[data-even]')));
    expect(words.style.right).not.toBe('');
  });

  it('puts the words of a put and a short sale on the other side', () => {
    for (const [points, even] of [[put, 'Break even, $47'], [short, 'Sold short at $50']] as const) {
      const { container, unmount } = render(<PayoffChart label="Falls as the price rises" points={[...points]} format={price} result={result} even={points === short ? (at) => `Sold short at ${at}` : undefined} />);
      const words = one(container, '[data-shaded-word="even"]');
      expect(words.textContent).toBe(even);
      expect(words.style.left).not.toBe('');
      unmount();
    }
  });

  it('finds room for a sold call under nought, and leaves out the end price its strike would meet', () => {
    const { container } = render(<PayoffChart label="A call sold on a share you own" points={[{ price: 30, result: -17 }, { price: 50, result: 3, says: 'Strike US$50' }, { price: 60, result: 3 }]} format={(at) => `US$${at}`} result={result} />);
    const words = one(container, '[data-shaded-word="even"]');
    expect(words.textContent).toBe('Break even, US$47');
    // It wraps in the room it has: held to one line, a wider face ran off the side of the card.
    expect(words.className).not.toContain('whitespace-nowrap');
    // Under nought and past the crossing, where the line is over it.
    expect(top(words)).toBeGreaterThan(top(one(container, '[data-even]')));
    expect(words.style.left).not.toBe('');
    expect(says(container, 'data-foot-word').sort()).toEqual(['Strike US$50', 'US$30']);
  });

  it('prints a corner\'s own words along the foot, and leaves out an end that would meet them', () => {
    const { container, rerender } = render(<PayoffChart label="Put" points={put} format={price} result={result} />);
    expect(says(container, 'data-foot-word').sort()).toEqual(['$20', '$80', 'Strike $50']);
    rerender(<PayoffChart label="Near one end" points={[{ price: 45, result: -3 }, { price: 50, result: -3, says: 'Strike $50' }, { price: 100, result: 47 }]} format={price} result={result} />);
    expect(says(container, 'data-foot-word').sort()).toEqual(['$100', 'Strike $50']);
  });

  it('names the break-even under the chart when it has no room, or there are two', () => {
    const { container, rerender } = render(<PayoffChart label="Two" points={[{ price: 30, result: 10 }, { price: 50, result: -10 }, { price: 70, result: 10 }]} format={price} result={result} />);
    expect(container.querySelectorAll('[data-even]')).toHaveLength(2);
    expect(container.querySelector('[data-shaded-word="even"]')).toBeNull();
    expect(one(container, '[data-even-under]').textContent).toBe('Break even, $40 and $60');
    rerender(<PayoffChart label="Long words" points={call} even={(at) => `This trade has paid for itself once the share is at ${at}`} format={price} result={result} />);
    expect(container.querySelector('[data-shaded-word="even"]')).toBeNull();
    expect(one(container, '[data-even-under]').textContent).toContain('$53');
  });

  it('shades only what is there, and names no break-even when nought is never crossed', () => {
    const { container } = render(<PayoffChart label="Only a loss" points={[{ price: 10, result: -2 }, { price: 20, result: -4 }]} format={price} result={result} />);
    expect(container.querySelector('[data-shade="loss"]')).toBeTruthy();
    expect(container.querySelector('[data-shade="gain"]')).toBeNull();
    expect(container.querySelector('[data-even]')).toBeNull();
    expect(container.querySelector('[data-even-under]')).toBeNull();
  });

  it('draws nothing without two prices', () => {
    const { container, rerender } = render(<PayoffChart label="None" points={[]} format={price} result={result} />);
    expect(container.innerHTML).toBe('');
    rerender(<PayoffChart label="One" points={[{ price: 50, result: 1 }, { price: Number.NaN, result: 2 }]} format={price} result={result} />);
    expect(container.innerHTML).toBe('');
  });
});

describe('BandChart', () => {
  const points = [50, 51, 50, 53, 50, 49];
  const band = [50, 50, 50, 50.5, 50.5, 50].map((middle, at) => ({ low: middle - 1 - at / 2, high: middle + 1 + at / 2 }));
  const draw = (notes: BandNote[], more: Partial<Parameters<typeof BandChart>[0]> = {}) => render(<BandChart label="A price in a band" points={points} band={band} format={price} notes={notes} {...more} />).container;

  it('is one picture, with the price, the band and round prices beside it', () => {
    const box = draw([], { middle: [50, 50, 50, 50.5, 50.5, 50] });
    expect(screen.getByRole('img', { name: 'A price in a band' })).toBeTruthy();
    expect(box.querySelectorAll('[data-band]')).toHaveLength(1);
    expect(box.querySelectorAll('[data-line]')).toHaveLength(2);
    expect(says(box, 'data-scale')).toEqual(['$54', '$52', '$50', '$48', '$46']);
  });

  it('breaks the band and its average where they are not known, and still draws the price there', () => {
    const box = draw([], { band: [null, band[1]!, band[2]!, null, band[4]!, band[5]!], middle: [null, 50, 50, null, 50.5, 50] });
    const starts = (line: string) => one(box, `[data-line="${line}"]`).getAttribute('d')!.split('M').length - 1;
    expect(box.querySelectorAll('[data-band]')).toHaveLength(2);
    expect(starts('middle')).toBe(2);
    expect(starts('price')).toBe(1);
  });

  it('marks a day outside the band, with its words clear of the price', () => {
    const box = draw([{ says: 'Outside', at: 3, side: 'over', dot: true }]);
    const dot = one(box, '[data-band-dot]');
    const words = one(box, '[data-shaded-word="note"]');
    expect(top(words) + 16).toBeLessThanOrEqual(top(dot) - 6);
  });

  it('moves two sets of words apart when they would meet, and makes room for them', () => {
    const box = draw([{ says: 'The first set of words', at: 3, side: 'over' }, { says: 'The second set of words', at: 4, side: 'over' }]);
    const [first, second] = [...box.querySelectorAll<HTMLElement>('[data-shaded-word="note"]')] as [HTMLElement, HTMLElement];
    expect(Math.abs(top(first) - top(second))).toBeGreaterThanOrEqual(16);
    const room = parseFloat((one(box, '[data-band-chart]').firstElementChild as HTMLElement).style.paddingTop);
    expect(room).toBeGreaterThanOrEqual(-Math.min(top(first), top(second)));
  });

  // At these prices the gap between two moved notes is 17.999999999999996, not 18. When 18 was asked for, this never ended.
  it.each([['over', 58.88], ['under', 50.02]] as const)('settles notes %s the line where the sums are not whole', (side, at) => {
    const box = draw(['One set of words', 'Two sets of words', 'Three sets of words'].map((words, day) => ({ says: words, at: day + 1, side })), { points: Array<number>(6).fill(at), band: [], marks: [60, 40] });
    const tops = [...box.querySelectorAll<HTMLElement>('[data-shaded-word="note"]')].map(top).sort((a, b) => a - b);
    expect(tops).toHaveLength(3);
    expect(tops[1]! - tops[0]!).toBeCloseTo(18);
    expect(tops[2]! - tops[1]!).toBeCloseTo(18);
  });

  it('leaves out a note on a day that is not there, or a dot with no price', () => {
    const box = draw([{ says: 'Past the end', at: 9, side: 'over' }, { says: 'No price', at: 1, side: 'over', dot: true }], { points: [50, null, 50, 53, 50, 49] });
    expect(box.querySelectorAll('[data-shaded-word]')).toHaveLength(0);
  });

  it('draws nothing without two prices', () => {
    expect(draw([], { points: [50, null, null, null, null, null] }).innerHTML).toBe('');
  });
});
