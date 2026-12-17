/** The colour reader behind the e2e contrast checks: every format Chrome reports, and a faint label that must fail. */
import { describe, expect, it } from 'vitest';
import { contrast, parseColour } from './colour';

const WHITE = parseColour('rgb(255, 255, 255)');

describe('parseColour', () => {
  it('reads rgb() and rgba() as 0-255 channels', () => {
    expect(parseColour('rgb(139, 71, 17)')).toEqual([139, 71, 17, 1]);
    expect(parseColour('rgba(7, 98, 76, 0.55)')).toEqual([7, 98, 76, 0.55]);
    expect(parseColour('rgb(7 98 76 / 55%)')).toEqual([7, 98, 76, 0.55]);
    expect(parseColour('transparent')).toEqual([0, 0, 0, 0]);
  });

  it('reads color(srgb ...) as 0-1 channels, with and without an alpha', () => {
    const [r, g, b, a] = parseColour('color(srgb 0.547059 0.277451 0.0676471)');
    expect([Math.round(r), Math.round(g), Math.round(b), a]).toEqual([140, 71, 17, 1]);
    expect(parseColour('color(srgb 1 1 1 / 0.2)')).toEqual([255, 255, 255, 0.2]);
  });

  it('throws on a format it does not know, never reading it as black', () => {
    for (const css of ['oklch(0.6 0.1 40)', 'hsl(20 80% 30%)', 'color(display-p3 0.5 0.2 0.1)', 'rgb(50%, 10%, 5%)', 'color(srgb 140 71 17)', 'currentcolor', '']) {
      expect(() => parseColour(css), css).toThrow();
    }
  });
});

describe('contrast', () => {
  it('passes a solid label and fails the same label at 20%', () => {
    const solid = parseColour('color(srgb 0.547059 0.277451 0.0676471)');
    expect(contrast(solid, WHITE)).toBeGreaterThan(4.5);
    const faint = parseColour('color(srgb 0.547059 0.277451 0.0676471 / 0.2)');
    expect(contrast(faint, WHITE)).toBeLessThan(4.5);
  });

  it('fails a pale label the old reader would have passed as near-black', () => {
    const pale = 'color(srgb 0.8 0.8 0.8)';
    expect(contrast(parseColour(pale), WHITE)).toBeLessThan(4.5);
    // What the replaced `match(/[\d.]+/g)` reader made of it: 0.8 out of 255, close to black.
    const old = (pale.match(/[\d.]+/g) ?? []).map(Number);
    expect(contrast([old[0], old[1], old[2], 1], WHITE)).toBeGreaterThan(4.5);
  });

  it('refuses a see-through background rather than guessing what is under it', () => {
    expect(() => contrast(WHITE, parseColour('rgba(0, 0, 0, 0.5)'))).toThrow();
  });
});
