// @vitest-environment jsdom
/** When the summary step is down the page shows the kit's notice and a headline list, never "nothing found" and never the old card. */
import { cleanup, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const read = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
vi.mock('@/lib/smart-money-live', () => ({ fetchLiveSmartMoney: async () => read.value }));
vi.mock('@/lib/data', () => ({ getDashboardData: async () => ({ signals: [], tickers: [], portfolio: [], watchlist: [], mode: 'live' }) }));
vi.mock('@/lib/updates/book', () => ({ bookFor: () => ({}) }));
vi.mock('@/components/AppShell', () => ({ AppShell: ({ children }: { children: ReactNode }) => <>{children}</> }));
vi.mock('@/components/SmartMoneyCard', () => ({ SmartMoneyCard: () => null }));
vi.mock('@/components/LocalTime', () => ({ LocalTime: ({ iso }: { iso: string }) => <span>{iso.slice(0, 10)}</span> }));
vi.mock('next/link', () => ({ default: ({ href, children }: { href: string; children: ReactNode }) => <a href={href}>{children}</a> }));

import Page from '@/app/smart-money/page';

afterEach(cleanup);

describe('/smart-money, headlines only', () => {
  it('says backing events could not be worked out and lists the headlines as links out', async () => {
    read.value = { status: 'headlines', readAt: '2026-12-17T10:00:00Z', headlines: [{ headline: 'Rocket Lab wins NASA award', source: 'Example Wire', datetime: 1765965600, url: 'https://example.com/a' }] };
    render(await Page());
    expect(screen.getByText('Backing events could not be worked out')).toBeTruthy();
    const link = screen.getByRole('link', { name: /Rocket Lab wins NASA award/ });
    expect(link.getAttribute('href')).toBe('https://example.com/a');
    expect(link.getAttribute('target')).toBe('_blank');
    expect(document.body.textContent).toMatch(/headlines are below as they came/);
    expect(document.body.textContent).not.toMatch(/Nothing found|Latest source headlines|summary is unavailable/);
  });
  it('says so when there are no linked headlines either', async () => {
    read.value = { status: 'headlines', readAt: '2026-12-17T10:00:00Z', headlines: [] };
    render(await Page());
    expect(screen.getByText('No headlines to show')).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/headlines are below as they came/);
  });
});
