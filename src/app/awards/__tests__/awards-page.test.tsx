// @vitest-environment jsdom
/** The page carries the name the menu opens it by, on the screen and in the browser tab. */
import { cleanup, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { NAV_ITEMS } from '@/lib/nav-pages';

vi.mock('@/lib/data', () => ({ getDashboardData: async () => ({ signals: [], tickers: [] }) }));
vi.mock('@/lib/ingestion/usaspending', () => ({
  resolveGovAwards: async () => ({ awards: [], source: 'live', fetchedAt: '2026-12-24T01:44:00Z', liveAwardCount: 0, readStatus: 'complete', recipientsSucceeded: 0, recipientsQueried: 0 }),
}));
vi.mock('@/components/AppShell', () => ({ AppShell: ({ children }: { children: ReactNode }) => <>{children}</> }));

import AwardsPage, { metadata } from '@/app/awards/page';
import { GovAwardsRead } from '@/components/gov/GovAwardsRead';
import { getDashboardData } from '@/lib/data';

afterEach(cleanup);

describe('/awards', () => {
  const menuName = NAV_ITEMS.find((item) => item.href === '/awards')!.label;

  it('opens under its menu name before the awards are read, with grey bars and no word of there being none', async () => {
    render(await AwardsPage());
    expect(screen.getAllByRole('heading', { level: 1 }).map((heading) => heading.textContent)).toEqual([menuName]);
    expect(screen.getByRole('link', { name: 'Back' }).getAttribute('href')).toBe('/');
    expect(screen.getByRole('status').textContent).toBe('Reading USAspending');
    expect(document.querySelectorAll('[data-skeleton]').length).toBeGreaterThan(8);
    expect(screen.queryByText('No live awards yet')).toBeNull();
  });

  it('is titled by its menu name, over what the page lists', async () => {
    render(await GovAwardsRead({ title: menuName, data: await getDashboardData() }));
    expect(menuName).toBe('Government contracts');
    expect(screen.getAllByRole('heading', { level: 1 }).map((heading) => heading.textContent)).toEqual([menuName]);
    expect(screen.getByText('US contracts to companies Lyra follows')).toBeTruthy();
    // The view draws the header and the page under it; this read found nothing.
    expect(screen.getByRole('link', { name: 'Back' }).getAttribute('href')).toBe('/');
    expect(screen.getByText('No live awards yet')).toBeTruthy();
  });

  it('names the browser tab the same', () => {
    expect(metadata.title).toBe(menuName);
  });
});
