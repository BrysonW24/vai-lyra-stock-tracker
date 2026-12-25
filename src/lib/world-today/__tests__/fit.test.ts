import { expect, it } from 'vitest';
import { CHARTS } from '../registry';

/**
 * Each letter's width on an iPhone at a tile's size (12px, medium weight), measured in Chrome with the app's own font
 * list on a Mac. A name's letters add up to its width within 1.4px, and almost always to a little more.
 */
const WIDTHS: Record<string, number> = {
  ' ': 3.28, $: 7.72, '&': 8.67, '-': 5.71, '.': 3.77, '/': 3.77, ':': 3.77, 0: 7.78, 1: 5.76, 2: 7.4, 3: 7.69, 4: 7.9, 5: 7.6, A: 8.32, B: 8.03, C: 8.69, D: 8.8, E: 7.25, F: 6.97, G: 9.01,
  H: 9.07, I: 3.42, J: 6.71, K: 8.11, L: 6.92, M: 10.62, N: 9.01, O: 9.32, P: 7.78, R: 8, S: 7.8, T: 7.71, U: 8.94, V: 8.27, W: 11.78, X: 8.35, Y: 8.07, Z: 8, a: 6.77, b: 7.52, c: 6.83,
  d: 7.52, e: 6.97, f: 4.55, g: 7.46, h: 7.24, i: 3.12, k: 6.75, l: 3.21, m: 10.69, n: 7.18, o: 7.21, p: 7.47, q: 7.46, r: 4.88, s: 6.34, t: 4.58, u: 7.18, v: 6.67, w: 9.59, x: 6.52, y: 6.73, z: 6.58,
};
const widthOf = (name: string) => [...name].reduce((sum, letter) => sum + (WIDTHS[letter] ?? 12), 0);

/** The narrowest tile (TrendTiles, 74px) less its own 4px on the left and 3px on the right. */
const ROOM = 67;

it('every name on a tile fits the narrowest tile there is, on the wall and on What changed', () => {
  const names = CHARTS.flatMap(({ short, alone }) => [short!, alone ?? short!]);
  expect(names).toHaveLength(400);
  expect(names.filter((name) => widthOf(name) > ROOM)).toEqual([]);
});

it('the line that leads What changed fits a phone 320px wide, whichever chart it is', () => {
  // Off the screen: the page and card margins (2 x 16, 2 x 17), the arrow and the space before it (28).
  const names = CHARTS.map(({ short, alone }) => alone ?? short!);
  const lines = names.flatMap((name) => [`${name}: above its 200 day average`, `${name}: below its 200 day average`]);
  expect(lines.filter((line) => widthOf(line) > 320 - 32 - 34 - 28)).toEqual([]);
});
