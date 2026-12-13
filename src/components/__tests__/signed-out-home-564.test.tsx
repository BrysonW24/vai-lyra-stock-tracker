// @vitest-environment jsdom
/**
 * Row 564. Full-view Home told a visitor with no account "4 holdings, 6 watched" under Alerts. Those
 * counts are the scan's, across accounts: someone signed out holds and watches nothing, so the tile
 * says what the number is instead.
 */
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DashboardData } from '@/types/scanner';

const session = vi.hoisted(() => ({ current: null as null | { user: { id: string } } }));

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {} }), usePathname: () => '/', useSearchParams: () => new URLSearchParams() }));
vi.mock('@/lib/supabase/client', () => ({
  isSupabaseConfigured: () => true,
  createSupabaseBrowserClient: () => ({ auth: { getSession: () => Promise.resolve({ data: { session: session.current } }) } }),
}));
Object.defineProperty(window, 'matchMedia', {
  value: (query: string) => ({ matches: false, media: query, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {} }),
  configurable: true,
});

import { MetricStrip } from '@/components/MetricStrip';
import { demoDashboardData } from '@/lib/demo-data';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const account = {
  ...demoDashboardData,
  mode: 'supabase',
  latestRun: { ...demoDashboardData.latestRun, portfolioOverlaysCreated: 4, watchlistOverlaysCreated: 6 },
} as unknown as DashboardData;

async function everyFace() {
  vi.useFakeTimers();
  const view = render(<MetricStrip data={account} />);
  await act(async () => {
    await Promise.resolve();
  });
  let seen = view.container.textContent ?? '';
  for (let i = 0; i < 40; i++) {
    act(() => void vi.advanceTimersByTime(1500));
    seen += view.container.textContent ?? '';
  }
  return seen;
}

describe('the Alerts tile on Home (row 564)', () => {
  it('never tells a visitor with no account about holdings and watched names', async () => {
    session.current = null;
    const seen = await everyFace();
    expect(seen).not.toMatch(/\d+ holdings, \d+ watched/);
    expect(seen).toContain('Sent in the last scan');
    expect(seen).toContain('No account');
  });

  it('keeps the counts for a signed-in reader', async () => {
    session.current = { user: { id: 'u1' } };
    const seen = await everyFace();
    expect(seen).toContain('4 holdings, 6 watched');
    expect(seen).not.toContain('Sent in the last scan');
  });
});
