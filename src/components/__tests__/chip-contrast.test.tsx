// @vitest-environment jsdom
/**
 * Board row 463. Every coloured tag a reader meets on the calendar and the radar holds 4.5 to 1 on
 * its own fill, in both themes, on each surface it can sit on. The colours are worked out from the
 * classes the rendered element carries and the two stylesheets that give those classes a colour.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { CalendarView } from '@/components/calendar/CalendarView';
import { StatusBadge } from '@/components/StatusBadge';
import type { CalendarEvent } from '@/lib/calendar';
import { toneClass } from '@/lib/format';
import type { SignalRow, SignalStatus } from '@/types/scanner';

afterEach(cleanup);

type Theme = 'dark' | 'light';
type Rgb = number[];

const styles = path.resolve(__dirname, '../..');
const tokensCss = readFileSync(path.join(styles, 'styles/lyra-tokens.css'), 'utf8');
const globalsCss = readFileSync(path.join(styles, 'app/globals.css'), 'utf8');
const lightAt = tokensCss.indexOf(":root[data-theme='light'] {");
const tokenBlock: Record<Theme, string> = { dark: tokensCss.slice(0, lightAt), light: tokensCss.slice(lightAt) };

const token = (name: string, theme: Theme): Rgb => {
  const found = tokenBlock[theme].match(new RegExp(`--lyra-${name}-rgb: (\\d+) (\\d+) (\\d+)`));
  if (!found) throw new Error(`no ${theme} token for ${name}`);
  return found.slice(1).map(Number);
};
const mix = (top: Rgb, under: Rgb, alpha: number): Rgb => top.map((v, i) => v * alpha + under[i] * (1 - alpha));
const luminance = (rgb: Rgb) => {
  const [r, g, b] = rgb.map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: Rgb, b: Rgb) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

/** What the light theme sets for a class that globals.css names: class -> property -> value. */
const lightRules = new Map<string, Record<string, string>>();
for (const [, selectors, body] of globalsCss.matchAll(/((?::root\[data-theme='light'\] \.[^\s,{]+,?\s*)+)\{([^}]*)\}/g)) {
  for (const selector of selectors.split(',')) {
    const name = selector.trim().split(' .')[1]?.replace(/\\/g, '');
    if (!name) continue;
    const rule = lightRules.get(name) ?? {};
    // A later declaration of the same property wins, as it does in a browser.
    for (const [, prop, value] of body.matchAll(/([a-z-]+):\s*([^;]+);/g)) rule[prop] = value.trim();
    lightRules.set(name, rule);
  }
}

interface Paint {
  rgb: Rgb;
  alpha: number;
}

const paintOfValue = (value: string, theme: Theme): Paint => {
  const mixed = value.match(/^color-mix\(in srgb, rgb\(var\(--lyra-([a-z0-9-]+)-rgb\)\) (\d+)%, rgb\(var\(--lyra-([a-z0-9-]+)-rgb\)\)\)$/);
  if (mixed) return { rgb: mix(token(mixed[1], theme), token(mixed[3], theme), Number(mixed[2]) / 100), alpha: 1 };
  const plain = value.match(/^rgb\(var\(--lyra-([a-z0-9-]+)-rgb\) \/ ([\d.]+)\)$/);
  if (plain) return { rgb: token(plain[1], theme), alpha: Number(plain[2]) };
  throw new Error(`cannot read the colour "${value}"`);
};

/** The paint one class gives: a literal such as text-[#ff6b6b], or a token such as bg-negative/10. */
const paintOfClass = (cls: string, kind: 'text' | 'bg', theme: Theme): Paint => {
  const prop = kind === 'text' ? 'color' : 'background-color';
  const themed = theme === 'light' ? lightRules.get(cls)?.[prop] : undefined;
  if (themed) return paintOfValue(themed, theme);
  const literal = cls.match(/^(?:text|bg)-\[#([0-9a-f]{6})\]$/i);
  if (literal) return { rgb: [0, 2, 4].map((i) => parseInt(literal[1].slice(i, i + 2), 16)), alpha: 1 };
  const [name, alpha] = cls.replace(/^(text|bg)-/, '').split('/');
  return { rgb: token(name, theme), alpha: alpha ? Number(alpha) / 100 : 1 };
};

const SIZES = /^text-(xs|sm|base|lg|xl|\[\d+px\])$/;

/** The lowest ratio of an element's text against its own fill, over each surface it can sit on. */
function worstRatio(el: Element, theme: Theme): number {
  const classes = el.className.split(/\s+/);
  const textClass = classes.find((c) => c.startsWith('text-') && !SIZES.test(c));
  const bgClass = classes.find((c) => c.startsWith('bg-'));
  if (!textClass) throw new Error(`no text colour on "${el.className}"`);
  const text = paintOfClass(textClass, 'text', theme);
  return Math.min(
    ...['panel', 'panel-deep', 'well'].map((surface) => {
      const under = token(surface, theme);
      const fill = bgClass ? paintOfClass(bgClass, 'bg', theme) : { rgb: under, alpha: 1 };
      return contrast(text.rgb, mix(fill.rgb, under, fill.alpha));
    }),
  );
}

/** A tag whose words are dimmed with an opacity class reads fainter than its colour says. */
const dimmed = (el: Element) => [el, ...el.querySelectorAll('*')].some((n) => /(^|\s)opacity-\d/.test(n.getAttribute('class') ?? ''));

const TODAY = '2026-12-10';
const events: CalendarEvent[] = [
  { id: 'e1', date: '2026-12-12', type: 'earnings', ticker: 'NVDA', title: 'NVDA earnings', importance: 'high' },
  { id: 'e2', date: '2026-12-13', type: 'earnings', ticker: 'MSFT', title: 'MSFT investor update', importance: 'medium' },
  { id: 'e3', date: '2026-12-14', type: 'macro', ticker: null, title: 'Housing starts', importance: 'low' },
];
const signals = [
  { symbol: 'NVDA', status: 'strong_setup' },
  { symbol: 'MSFT', status: 'watchlist_setup' },
] as SignalRow[];

const THEMES: Theme[] = ['dark', 'light'];

describe('calendar tags', () => {
  it.each(THEMES)('importance tags read at 4.5 to 1 or better in %s', (theme) => {
    render(<CalendarView signals={signals} events={events} source="live" todayIso={TODAY} />);
    for (const word of ['high', 'medium', 'low']) {
      const tag = screen.getByText(word, { selector: 'div' });
      expect(worstRatio(tag, theme), `${word} in ${theme}`).toBeGreaterThanOrEqual(4.5);
      expect(dimmed(tag), `${word} is dimmed`).toBe(false);
    }
  });

  it.each(THEMES)('the "NVDA in 2d" alert chip reads at 4.5 to 1 or better in %s', (theme) => {
    render(<CalendarView signals={signals} events={events} source="live" todayIso={TODAY} />);
    const chip = screen.getAllByText('in 2d').map((n) => n.parentElement!).find((n) => n.textContent === 'NVDAin 2d')!;
    expect(chip).toBeTruthy();
    expect(worstRatio(chip, theme)).toBeGreaterThanOrEqual(4.5);
    expect(dimmed(chip)).toBe(false);
  });
});

describe('signal status chips', () => {
  const statuses: SignalStatus[] = ['strong_setup', 'watchlist_setup', 'no_signal', 'weakening', 'invalidated', 'overextended'];
  it.each(THEMES.flatMap((theme) => statuses.map((status) => [status, theme] as const)))('%s reads at 4.5 to 1 or better in %s', (status, theme) => {
    const { container } = render(<StatusBadge status={status} />);
    expect(worstRatio(container.firstElementChild!, theme)).toBeGreaterThanOrEqual(4.5);
  });
});

describe('gain and loss figures', () => {
  it.each(THEMES.flatMap((theme) => [-20, 37].map((value) => [value, theme] as const)))('%d reads at 4.5 to 1 or better in %s', (value, theme) => {
    const { container } = render(<span className={toneClass(value)}>{value}</span>);
    expect(worstRatio(container.firstElementChild!, theme)).toBeGreaterThanOrEqual(4.5);
  });
});
