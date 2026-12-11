// @vitest-environment jsdom
/**
 * Row 613 (walk V9-011): the "accelerating" pill on /themes and a theme's own page read 4.4 to 1 in
 * light. Its green was plain positive on a 10% positive tint, which a grey well under it pulls to
 * 4.26. The literal green now takes the light positive mix (75% toward ink) the other status words
 * use. Every maturity pill is checked on the surfaces it can sit on, in both themes, with the colours
 * worked out from the classes the rendered pill carries and the two stylesheets.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { cleanup, render } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ThemeDossier } from '@/components/themes/ThemeDossier';
import { ThemeRadar } from '@/components/themes/ThemeRadar';
import { demoDashboardData } from '@/lib/demo-data';
import { MATURITY_TONE, getCapitalEvents, getInvestorsForTheme, getNodesForTheme, getThemes, scoreThemeCompanies } from '@/lib/world-radar';
import { installMemoryStorage } from '../../../tests/setup/memory-storage';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {}, refresh: () => {} }), usePathname: () => '/themes', useSearchParams: () => new URLSearchParams() }));
vi.mock('next/link', () => ({
  default: ({ href, children, className }: { href: string; children: ReactNode; className?: string }) => (
    <a href={href} className={className}>
      {children}
    </a>
  ),
}));

beforeEach(() => {
  installMemoryStorage();
  vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new Error('offline'))));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

type Theme = 'dark' | 'light';
type Rgb = number[];

const src = path.resolve(__dirname, '../..');
const tokensCss = readFileSync(path.join(src, 'styles/lyra-tokens.css'), 'utf8');
const globalsCss = readFileSync(path.join(src, 'app/globals.css'), 'utf8');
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

/** What the light theme sets for each class globals.css names; a later declaration wins. */
const lightRules = new Map<string, Record<string, string>>();
for (const [, selectors, body] of globalsCss.matchAll(/((?::root\[data-theme='light'\] \.[^\s,{]+,?\s*)+)\{([^}]*)\}/g)) {
  for (const selector of selectors.split(',')) {
    const name = selector.trim().split(' .')[1]?.replace(/\\/g, '');
    if (!name) continue;
    const rule = lightRules.get(name) ?? {};
    for (const [, prop, value] of body.matchAll(/([a-z-]+):\s*([^;]+);/g)) rule[prop] = value.trim();
    lightRules.set(name, rule);
  }
}

const paintOfValue = (value: string, theme: Theme): { rgb: Rgb; alpha: number } => {
  const mixed = value.match(/^color-mix\(in srgb, rgb\(var\(--lyra-([a-z0-9-]+)-rgb\)\) (\d+)%, rgb\(var\(--lyra-([a-z0-9-]+)-rgb\)\)\)$/);
  if (mixed) return { rgb: mix(token(mixed[1], theme), token(mixed[3], theme), Number(mixed[2]) / 100), alpha: 1 };
  const plain = value.match(/^rgb\(var\(--lyra-([a-z0-9-]+)-rgb\) \/ ([\d.]+)\)$/);
  if (plain) return { rgb: token(plain[1], theme), alpha: Number(plain[2]) };
  throw new Error(`cannot read the colour "${value}"`);
};
const paintOfClass = (cls: string, kind: 'text' | 'bg', theme: Theme) => {
  const themed = theme === 'light' ? lightRules.get(cls)?.[kind === 'text' ? 'color' : 'background-color'] : undefined;
  if (themed) return paintOfValue(themed, theme);
  const literal = cls.match(/^(?:text|bg)-\[#([0-9a-f]{6})\]$/i);
  if (!literal) throw new Error(`no colour for ${cls}`);
  return { rgb: [0, 2, 4].map((i) => parseInt(literal[1].slice(i, i + 2), 16)), alpha: 1 };
};

/** The lowest ratio of a pill's words on its own fill, over each surface it can sit on. */
function worstRatio(el: Element, theme: Theme): number {
  const classes = (el.getAttribute('class') ?? '').split(/\s+/);
  const text = paintOfClass(classes.find((c) => /^text-\[#/.test(c))!, 'text', theme);
  const fill = paintOfClass(classes.find((c) => /^bg-\[#/.test(c))!, 'bg', theme);
  return Math.min(
    ...['panel', 'panel-deep', 'well'].map((surface) => {
      const painted = mix(fill.rgb, token(surface, theme), fill.alpha);
      return contrast(mix(text.rgb, painted, text.alpha), painted);
    }),
  );
}

const momentum = Object.fromEntries(demoDashboardData.signals.map((s) => [s.symbol, s.score]));
const TONES = Object.entries(MATURITY_TONE);

/** The maturity pills a render shows, each with the maturity its colours belong to. */
function pills(root: Element) {
  return [...root.querySelectorAll('span')].flatMap((el) => {
    const cls = el.getAttribute('class') ?? '';
    const tone = TONES.find(([, value]) => value.split(' ').every((c) => cls.split(/\s+/).includes(c)));
    return tone ? [{ el, maturity: tone[0] }] : [];
  });
}

function radar() {
  const themes = getThemes();
  const topBySlug: Record<string, { symbol: string; total: number }[]> = {};
  const latestEventBySlug: Record<string, { summary: string; date: string } | null> = {};
  for (const theme of themes) {
    topBySlug[theme.slug] = scoreThemeCompanies(theme.slug, momentum).slice(0, 3).map((c) => ({ symbol: c.symbol, total: c.score.total }));
    const latest = getCapitalEvents(theme.slug)[0];
    latestEventBySlug[theme.slug] = latest ? { summary: latest.summary, date: latest.date } : null;
  }
  return render(<ThemeRadar themes={themes} topBySlug={topBySlug} latestEventBySlug={latestEventBySlug} />);
}

describe('theme maturity pills read at 4.5 to 1 or better (row 613)', () => {
  it.each<Theme>(['dark', 'light'])('on /themes in %s', (theme) => {
    const { container } = radar();
    const found = pills(container);
    expect(found.some((p) => p.maturity === 'accelerating')).toBe(true);
    for (const { el, maturity } of found) expect(worstRatio(el, theme), `${maturity} in ${theme}`).toBeGreaterThanOrEqual(4.5);
  });

  it.each<Theme>(['dark', 'light'])('on /themes/agi-infrastructure in %s', (theme) => {
    const slug = 'agi-infrastructure';
    const t = getThemes().find((x) => x.slug === slug)!;
    const companies = scoreThemeCompanies(slug, momentum);
    const { container } = render(
      <ThemeDossier theme={t} nodes={getNodesForTheme(slug)} companies={companies} events={getCapitalEvents(slug)} investors={getInvestorsForTheme(slug)} />,
    );
    const found = pills(container).filter((p) => p.maturity === 'accelerating');
    expect(found.length).toBeGreaterThan(0);
    for (const { el } of found) expect(worstRatio(el, theme)).toBeGreaterThanOrEqual(4.5);
  });
});
