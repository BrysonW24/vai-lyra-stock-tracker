// @vitest-environment jsdom
/** Row 381: the cadence says what is true (scans about every 30 minutes, scores daily bars), no "1H"; a signed-out visitor's Mode is not Live. */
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
  it('says every 30 minutes and daily bars, never a 1H timeframe', () => {
    session.current = { user: 'u1' };
    const text = render(<MetricStrip data={data} />).container.textContent ?? '';
    expect(text).toContain('Every 30 min');
    expect(text).toContain('scores daily bars');
    expect(text).not.toMatch(/\b1H\b/);
  });

  it('shows a signed-out visitor "No account", not the device default Live', async () => {
    session.current = null;
    const { container } = render(<MetricStrip data={data} />);
    await waitFor(() => expect(container.textContent).toContain('No account'));
    expect(container.textContent).toContain('Sign in for alerts');
    expect(container.textContent).not.toContain('Tap avatar');
  });
});
