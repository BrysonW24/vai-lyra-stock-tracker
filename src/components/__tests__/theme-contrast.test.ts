import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/** Every text token must read at WCAG AA (4.5:1) on every surface it can sit on, in both themes. */
const css = readFileSync(join(__dirname, '../../styles/lyra-tokens.css'), 'utf8');
const split = css.indexOf(":root[data-theme='light']");
const themes = { dark: css.slice(0, split), light: css.slice(split) };

const hex = (theme: string, name: string) => theme.match(new RegExp(`--lyra-${name}: (#[0-9a-f]{6});`))![1];
const channel = (c: number) => (c / 255 <= 0.03928 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4);
const luminance = (h: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => channel(parseInt(h.slice(i, i + 2), 16)));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

const SURFACES = ['ground', 'chrome', 'panel', 'panel-deep', 'well', 'paper'];
const TEXT = ['ink', 'ink-title', 'ink-2', 'ink-3', 'ink-dim', 'accent', 'positive', 'negative', 'negative-soft', 'pending', 'blue-info', 'select'];
const ON_TINT = [
  ['accent', 'accent-tint'],
  ['positive', 'positive-tint'],
  ['blue-info', 'blue-tint'],
  ['select', 'select-tint'],
];

describe.each(Object.entries(themes))('%s theme contrast', (_name, theme) => {
  it('reads every text token on every surface', () => {
    const pairs = [...TEXT.flatMap((t) => SURFACES.map((s) => [t, s])), ...ON_TINT];
    const failures = pairs
      .map(([t, s]) => ({ pair: `${t} on ${s}`, ratio: Number(ratio(hex(theme, t), hex(theme, s)).toFixed(2)) }))
      .filter((p) => p.ratio < 4.5);
    expect(failures).toEqual([]);
  });
});
