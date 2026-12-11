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
    expect(screen.getByText('Your portfolio charts will appear here')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Add your first holding' }).getAttribute('href')).toBe('/holdings');
    expect(screen.queryByText('Composition')).toBeNull();
    expect(screen.queryByText('Sector exposure')).toBeNull();
    expect(screen.getAllByTestId('charts-empty-book')).toHaveLength(1);
  });
});
