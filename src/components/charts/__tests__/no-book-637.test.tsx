// @vitest-environment jsdom
/** Row 637: a reader with no holdings sees "No book yet" on Charts, not "Book $0.00", which reads as a figure. */
import { cleanup, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {} }), usePathname: () => '/charts', useSearchParams: () => new URLSearchParams() }));
vi.mock('@/lib/supabase/client', async (original) => ({ ...(await original<typeof import('@/lib/supabase/client')>()), isSupabaseConfigured: () => true }));
vi.mock('@/components/charts/ChartsTabs', () => ({ ChartsTabs: ({ portfolio }: { portfolio: ReactNode }) => <div>{portfolio}</div> }));

import { ChartsView } from '@/components/charts/ChartsView';
import { demoDashboardData } from '@/lib/demo-data';

afterEach(cleanup);

describe('Charts says there is no book when there are no holdings (row 637)', () => {
  it('shows "No book yet" and no dollar book figure', () => {
    const { container } = render(<ChartsView data={{ ...demoDashboardData, mode: 'supabase', portfolio: [] }} />);
    expect(screen.getByTestId('no-book').textContent).toBe('No book yet');
    expect(container.textContent).not.toMatch(/Book\s*\$0\.00/);
  });

  it('still shows the book value when there are holdings', () => {
    expect(demoDashboardData.portfolio.length).toBeGreaterThan(0);
    const { container } = render(<ChartsView data={{ ...demoDashboardData, mode: 'supabase' }} />);
    expect(screen.queryByTestId('no-book')).toBeNull();
    expect(container.textContent).toMatch(/Book\s*[$A]/);
  });
});
