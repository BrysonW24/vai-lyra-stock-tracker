/**
 * /graph's rings: the drawing's colours, each readable on the card the map is drawn on. A colour is worked out
 * from the token a kind is given and the stylesheet that gives the token its value, in both themes.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { NODE_COLOR } from '@/lib/findings/graph';

const css = readFileSync(path.resolve(__dirname, '../../../styles/lyra-tokens.css'), 'utf8');
const lightAt = css.indexOf(":root[data-theme='light'] {");
const block = { dark: css.slice(0, lightAt), light: css.slice(lightAt) };
type Theme = keyof typeof block;

/** The hex a theme paints for `var(--lyra-…)`. */
const painted = (color: string, theme: Theme): string => {
  const token = /^var\((--lyra-[\w-]+)\)$/.exec(color)?.[1];
  const value = token && new RegExp(`${token}: (#[0-9a-f]{6});`).exec(block[theme])?.[1];
  if (!value) throw new Error(`${color} has no ${theme} value`);
  return value;
};

const lum = (hex: string) => {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const contrast = (a: string, b: string) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

describe.each<[Theme, number]>([['dark', 3], ['light', 4.5]])('graph node colours in the %s theme', (theme, least) => {
  const rings = [...new Set(Object.values(NODE_COLOR))].map((color) => painted(color, theme));

  it("draw a company blue, a theme violet, a bottleneck amber and an agency green, in the kit's own values", () => {
    const drawn = [NODE_COLOR.company, NODE_COLOR.theme, NODE_COLOR.supply_chain_node, NODE_COLOR.government_agency];
    const kit = ['blue', 'pending', 'accent', 'positive'].map((name) => `var(--lyra-${name})`);
    expect(drawn.map((color) => painted(color, theme))).toEqual(kit.map((color) => painted(color, theme)));
  });

  it('are seven, no two alike, and each reads on the card', () => {
    expect(new Set(rings).size).toBe(7);
    const card = painted('var(--lyra-panel)', theme);
    for (const ring of rings) expect(contrast(ring, card), ring).toBeGreaterThanOrEqual(least);
  });
});
