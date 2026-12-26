// @vitest-environment jsdom
/** Row 602: the Charts Portfolio tab with no holdings is one honest card, not two empty panels and a blank stretch. */
import { cleanup, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {} }), usePathname: () => '/charts', useSearchParams: () => new URLSearchParams() }));
vi.mock('@/lib/supabase/client', async (original) => ({ ...(await original<typeof import('@/lib/supabase/client')>()), isSupabaseConfigured: () => true }));
vi.mock('@/components/charts/ChartsTabs', () => ({ ChartsTabs: ({ portfolio }: { portfolio: ReactNode }) => <div>{portfolio}</div> }));

import { ChartsView } from '@/components/charts/ChartsView';
import { demoDashboardData } from '@/lib/demo-data';

afterEach(cleanup);

describe('Charts with no holdings', () => {
  it('shows one empty state that says what will appear and how to add, and no empty panels', () => {
    render(<ChartsView data={{ ...demoDashboardData, portfolio: [], watchlist: [] }} />);
    expect(screen.getByText(/^Your portfolio charts will appear/)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Add your first holding' }).getAttribute('href')).toBe('/holdings');
    expect(screen.queryByText('Composition')).toBeNull();
    expect(screen.queryByText('By sector')).toBeNull();
    expect(screen.getAllByTestId('charts-empty-book')).toHaveLength(1);
  });

  it('names the close the watched scores count to', () => {
    const watched = { ...demoDashboardData.signals[0]!, sample: false, scoredOn: 'daily' as const, scoredDay: '2026-12-23' };
    vi.useFakeTimers({ now: new Date('2026-12-24T02:00:00Z') });
    try {
      render(<ChartsView data={{ ...demoDashboardData, mode: 'supabase', portfolio: [], signals: [watched], watchlist: [{ ...demoDashboardData.watchlist[0]!, symbol: watched.symbol }] }} />);
      expect(document.body.textContent).toContain('Scores: Lyra, on Yahoo Finance prices to the Wed 23 Dec close');
    } finally {
      vi.useRealTimers();
    }
  });
});
