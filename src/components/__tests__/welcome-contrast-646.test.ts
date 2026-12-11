/**
 * Row 646: on /welcome the brand-blue words were 3.9:1 in dark, and the example figures were 2.8:1
 * (green) and 3.6:1 (red) in light. Reads the colours the page's theme CSS sets and checks each
 * against the ground it sits on.
 */
import { describe, expect, it } from 'vitest';
import { WELCOME_DARK_CSS } from '@/app/welcome/welcome-theme';

const lum = (hex: string) => {
  const c = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const ratio = (a: string, b: string) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);
/** The colour a rule gives the class `literal`, in the theme picked by `scope`. */
const colourFor = (scope: string, literal: string) => {
  const line = WELCOME_DARK_CSS.split('\n').find((l) => l.startsWith(scope) && l.includes(literal.replace('#', '\\#')));
  return line?.match(/color: #([0-9A-Fa-f]{6})/)?.[1];
};

describe('welcome page colours read at 4.5:1 (row 646)', () => {
  it('lifts brand-blue words in dark', () => {
    const c = colourFor(":root:not([data-theme='light'])", '#1E63FF');
    expect(c).toBeDefined();
    expect(ratio(c!, '07090C')).toBeGreaterThanOrEqual(4.5);
  });
  it.each(['#1FA971', '#E5484D'])('darkens the %s figures in light, on cream and on their tint', (literal) => {
    const c = colourFor(":root[data-theme='light']", literal);
    expect(c).toBeDefined();
    expect(ratio(c!, 'F7F6F2')).toBeGreaterThanOrEqual(4.5);
    expect(ratio(c!, 'E5F2EB')).toBeGreaterThanOrEqual(4.5);
  });
  it.each([
    ["#b45a1d", 'dark', '0D1117'], ["#8A6420", 'dark', '0D1117'],
    ["#189a66", 'light', 'e7f6ef'], ["#b45a1d", 'light', 'fdf3e4'], ["#8A6420", 'light', 'F5E9D2'], ["#1E63FF", 'light', 'DDE6F7'],
  ])('gives %s 4.5:1 in %s on its own ground', (literal, theme, ground) => {
    const scope = theme === 'dark' ? ":root:not([data-theme='light'])" : ":root[data-theme='light']";
    const c = colourFor(scope, literal);
    expect(c).toBeDefined();
    expect(ratio(c!, ground)).toBeGreaterThanOrEqual(4.5);
  });
});
