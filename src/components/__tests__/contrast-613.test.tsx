// @vitest-environment jsdom
/**
 * Row 613 (walk V9-011): the "accelerating" pill on /themes and a theme's own page read 4.4 to 1 in
 * light. The pill is gone (24 Dec 2026): explore-themes.html writes the stage into the line under a
 * theme's name ("Scaling · 14 companies"), in the kit's ink, with no fill of its own. The fact row 613
 * protects stays: a theme's stage reads at 4.5 to 1 or better on every surface its line can sit on, in
 * both themes. The colour is worked out from the class the rendered line carries and the token sheet.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { cleanup, fireEvent, render } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ThemeDossier } from '@/components/themes/ThemeDossier';
import { ThemeRadar } from '@/components/themes/ThemeRadar';
import { demoDashboardData } from '@/lib/demo-data';
import { getCapitalEvents, getInvestorsForTheme, getNodesForTheme, getThemes, scoreThemeCompanies } from '@/lib/world-radar';
import { installMemoryStorage } from '../../../tests/setup/memory-storage';
import { knownScores } from '@/lib/score-words';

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
const lightAt = tokensCss.indexOf(":root[data-theme='light'] {");
const tokenBlock: Record<Theme, string> = { dark: tokensCss.slice(0, lightAt), light: tokensCss.slice(lightAt) };
const token = (name: string, theme: Theme): Rgb => {
  const found = tokenBlock[theme].match(new RegExp(`--lyra-${name}-rgb: (\\d+) (\\d+) (\\d+)`));
  if (!found) throw new Error(`no ${theme} token for ${name}`);
  return found.slice(1).map(Number);
};
const luminance = (rgb: Rgb) => {
  const [r, g, b] = rgb.map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: Rgb, b: Rgb) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

/** The ink a line of words is drawn in, read from the class the rendered line carries. */
function inkOf(el: Element): string {
  const cls = (el.getAttribute('class') ?? '').split(/\s+/).find((c) => /^text-ink(-[a-z0-9]+)?$/.test(c));
  if (!cls) throw new Error(`no ink class on "${el.textContent}"`);
  return cls.slice('text-'.length);
}

/** The lowest ratio of a line's ink over each surface it can sit on. */
const worstRatio = (el: Element, surfaces: string[], theme: Theme) =>
  Math.min(...surfaces.map((surface) => contrast(token(inkOf(el), theme), token(surface, theme))));

const momentum = knownScores(demoDashboardData.signals);
/** A stage line: the stage word, then the count of companies. */
const STAGE_LINE = /^(Early|Scaling|Mature|Bubble risk|Cooling) · \d+ compan(y|ies)$/;

describe('a theme\'s stage reads at 4.5 to 1 or better (row 613)', () => {
  it.each<Theme>(['dark', 'light'])('on /themes in %s: under each theme\'s name, on the card and on the row a pointer is over', (theme) => {
    const view = render(<ThemeRadar themes={getThemes()} newest={getCapitalEvents().slice(0, 8)} />);
    fireEvent.click(view.getByRole('button', { name: `Show all ${getThemes().length}` }));
    const lines = view.getAllByText(STAGE_LINE);
    expect(lines).toHaveLength(getThemes().length);
    for (const line of lines) expect(worstRatio(line, ['panel', 'well'], theme), `${line.textContent} in ${theme}`).toBeGreaterThanOrEqual(4.5);
  });

  it.each<Theme>(['dark', 'light'])('on /themes/agi-infrastructure in %s: under the page\'s title', (theme) => {
    const slug = 'agi-infrastructure';
    const t = getThemes().find((x) => x.slug === slug)!;
    const companies = scoreThemeCompanies(slug, momentum);
    const view = render(
      <ThemeDossier theme={t} nodes={getNodesForTheme(slug)} companies={companies} events={getCapitalEvents(slug)} investors={getInvestorsForTheme(slug)} />,
    );
    const line = view.getByText(STAGE_LINE);
    // The head sits on the page itself, or on the top bar's tone where the page scrolls under it.
    expect(worstRatio(line, ['ground', 'chrome'], theme)).toBeGreaterThanOrEqual(4.5);
  });
});
