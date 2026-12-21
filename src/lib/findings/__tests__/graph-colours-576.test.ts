/** /graph's rings are theme tokens in the drawing's colours, and each reads on the card the map is drawn on. */
import { readFileSync } from 'node:fs';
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

  // The --lyra-panel of each theme: the map's card. The names under the rings are ordinary text.
  it('every value reads on its own theme\'s card', () => {
    expect(Object.values(NODE_PALETTE.light)).toHaveLength(7);
    for (const v of Object.values(NODE_PALETTE.light)) expect(contrast(v, '#ffffff')).toBeGreaterThanOrEqual(4.5);
    for (const v of Object.values(NODE_PALETTE.dark)) expect(contrast(v, '#0d141c')).toBeGreaterThanOrEqual(3);
  });

  it('draws a company blue, a theme violet, a bottleneck amber and an agency green, from the kit\'s own values', () => {
    const css = readFileSync('src/styles/lyra-tokens.css', 'utf8');
    const [dark, light] = [css.slice(0, css.indexOf("[data-theme='light']")), css.slice(css.indexOf("[data-theme='light']"))];
    const kit = { company: 'blue', theme: 'pending', chain: 'accent', agency: 'positive' } as const;
    for (const [sheet, palette] of [[dark, NODE_PALETTE.dark], [light, NODE_PALETTE.light]] as const) {
      for (const [kind, token] of Object.entries(kit)) expect(sheet).toContain(`--lyra-${token}: ${palette[kind as keyof typeof kit]};`);
      // The tokens and the palette are kept in step, and no two kinds share a colour.
      for (const [kind, value] of Object.entries(palette)) expect(sheet).toContain(`--lyra-node-${kind}: ${value};`);
      expect(new Set(Object.values(palette)).size).toBe(7);
    }
  });

  it('the light and dark sets name the same seven kinds', () => {
    expect(Object.keys(NODE_PALETTE.light)).toEqual(Object.keys(NODE_PALETTE.dark));
  });
});
