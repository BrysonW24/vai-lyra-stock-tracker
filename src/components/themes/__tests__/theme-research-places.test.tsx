// @vitest-environment jsdom
/**
 * Each theme page lists outside places to research the theme (founder, 18 Dec 2026). The list is data on the
 * theme in content/themes.jsonl; a theme with no list shows no block.
 */
import { cleanup, render, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ThemeDossier } from '@/components/themes/ThemeDossier';
import { getCapitalEvents, getNodesForTheme, getTheme, getThemes, scoreThemeCompanies, type Theme } from '@/lib/world-radar';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {}, refresh: () => {} }), usePathname: () => '/themes', useSearchParams: () => new URLSearchParams() }));
vi.mock('next/link', () => ({
  default: ({ href, children, className }: { href: string; children: ReactNode; className?: string }) => <a href={href} className={className}>{children}</a>,
}));

const fetchSpy = vi.fn((_input: unknown) => Promise.reject(new Error('offline')));
beforeEach(() => {
  installMemoryStorage();
  fetchSpy.mockClear();
  vi.stubGlobal('fetch', fetchSpy);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function themePage(theme: Theme) {
  const slug = theme.slug;
  return render(
    <ThemeDossier theme={theme} nodes={getNodesForTheme(slug)} companies={scoreThemeCompanies(slug, {})} events={getCapitalEvents(slug)} investors={[]} />,
  );
}

const researchBlock = () => document.querySelector('section[aria-labelledby="theme-research-title"]') as HTMLElement | null;

describe('where to research a theme', () => {
  it('lists the founder\'s five places on AGI Infrastructure, each opening the original in a new tab', () => {
    themePage(getTheme('agi-infrastructure')!);
    const block = researchBlock()!;
    expect(within(block).getByRole('heading', { name: 'Where to research this theme' })).toBeTruthy();
    expect(block.textContent).toContain('Places to read, not reasons to buy or sell.');
    const links = within(block).getAllByRole('link');
    expect(links.map((a) => a.getAttribute('href'))).toEqual([
      'https://ai-2027.com/',
      'https://www.aifutures.org/',
      'https://metr.org/time-horizons/',
      'https://artificialanalysis.ai/leaderboards/models',
      'https://epoch.ai/trends',
    ]);
    for (const link of links) {
      expect(link.getAttribute('target')).toBe('_blank');
      expect(link.getAttribute('rel')).toBe('noopener noreferrer');
      expect(link.className).toContain('min-h-11');
      expect(link.querySelector('img')).toBeNull();
    }
    expect(links[0].textContent).toContain('AI 2027');
    const first = links[0].closest('li')!;
    expect(first.textContent).toContain('month-by-month scenario');
    expect(first.textContent).toContain('One possible future, not a timetable.');
    const metr = links[2].closest('li')!;
    expect(metr.textContent).toContain('It measures selected tasks, not hours of reliable unattended work.');
  });

  it('shows every theme\'s own list with its name, line and limit, and fetches nothing from those sites', () => {
    for (const theme of getThemes()) {
      const places = theme.research ?? [];
      expect(places.length, theme.slug).toBeGreaterThanOrEqual(3);
      expect(places.length, theme.slug).toBeLessThanOrEqual(5);
      themePage(theme);
      const block = researchBlock()!;
      const items = block.querySelectorAll('li');
      expect(items, theme.slug).toHaveLength(places.length);
      places.forEach((place, index) => {
        expect(place.url, place.name).toMatch(/^https:\/\//);
        expect(place.url, place.name).not.toMatch(/utm_|[?&]ref=/);
        const item = items[index] as HTMLElement;
        expect(within(item).getByRole('link').getAttribute('href')).toBe(place.url);
        expect(item.textContent).toContain(place.name);
        expect(item.textContent).toContain(place.what);
        expect(item.textContent).toContain(place.limit);
      });
      cleanup();
    }
    const fetched = fetchSpy.mock.calls.map(([url]) => String(url));
    const outside = getThemes().flatMap((theme) => (theme.research ?? []).map((place) => new URL(place.url).host));
    expect(fetched.filter((url) => outside.some((host) => url.includes(host)))).toEqual([]);
  });

  it('shows no block for a theme with no list', () => {
    const { research: _dropped, ...bare } = getTheme('power-grid')!;
    themePage(bare);
    expect(researchBlock()).toBeNull();
    expect(document.body.textContent).not.toContain('Where to research this theme');
    cleanup();
    themePage({ ...bare, research: [] });
    expect(researchBlock()).toBeNull();
  });
});
