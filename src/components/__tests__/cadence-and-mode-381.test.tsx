// @vitest-environment jsdom
/** Row 381: each mode says which bars are true (an account stores hourly bars for alerts and shows daily-bar scores; Solo is daily only); a signed-out visitor's Mode is not Live. */
import { cleanup, render, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const session = vi.hoisted(() => ({ current: null as { user: string } | null }));
vi.mock('@/lib/supabase/client', () => ({
  isSupabaseConfigured: () => true,
  createSupabaseBrowserClient: () => ({ auth: { getSession: async () => ({ data: { session: session.current } }) } }),
}));

import { MetricStrip } from '@/components/MetricStrip';
import type { DashboardData } from '@/types/scanner';

afterEach(cleanup);
const data = { mode: 'supabase', portfolio: [], signals: [], watchlist: [], latestRun: { timeframe: '1h', finishedAt: '2026-12-07T09:00:00Z', tickersScanned: 9 } } as unknown as DashboardData;

describe('Full home cadence and mode', () => {
  it('says every 30 minutes, hourly bars for alerts and daily bars for scores', () => {
    session.current = { user: 'u1' };
    const text = render(<MetricStrip data={data} />).container.textContent ?? '';
    expect(text).toContain('Every 30 min');
    expect(text).toContain('Hourly bars for alerts · daily bars for scores');
  });

  it('shows a signed-out visitor "No account", not the device default Live', async () => {
    session.current = null;
    const { container } = render(<MetricStrip data={data} />);
    await waitFor(() => expect(container.textContent).toContain('No account'));
    expect(container.textContent).toContain('Sign in for alerts');
    expect(container.textContent).not.toContain('Tap avatar');
  });
});