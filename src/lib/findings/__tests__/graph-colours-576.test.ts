/** Row 576: /graph node rings and tickers are a theme token, and each light value reads on the light chrome. */
import { describe, expect, it } from 'vitest';
import { NODE_COLOR, NODE_PALETTE } from '@/lib/findings/graph';

const lum = (hex: string) => {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const contrast = (a: string, b: string) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

describe('graph node colours', () => {
  it('are theme tokens, not one fixed hex for both themes', () => {
    for (const value of Object.values(NODE_COLOR)) expect(value).toMatch(/^var\(--lyra-node-/);
  });

  it('every light value is at least 4.5:1 on the light chrome', () => {
    const chrome = '#eef2f7';
    const values = Object.values(NODE_PALETTE.light);
    expect(values.length).toBe(7);
    for (const v of values) expect(contrast(v, chrome)).toBeGreaterThanOrEqual(4.5);
  });

  it('the light and dark sets name the same seven kinds', () => {
    expect(Object.keys(NODE_PALETTE.light)).toEqual(Object.keys(NODE_PALETTE.dark));
  });
});
