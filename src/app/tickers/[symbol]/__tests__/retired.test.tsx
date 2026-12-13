/** A copy with no database still knows which names were retired by hand, and says so. */
import type { ReactElement } from 'react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/data', () => ({ getDashboardData: async () => ({ mode: 'solo', signals: [], tickers: [] }) }));
vi.mock('@/lib/intelligence-live', () => ({ getIntelligenceLive: async () => ({ feed: [], source: 'sample' }) }));
vi.mock('@/lib/calendar-live', () => ({ getCalendarEventsLive: async () => ({ events: [], source: 'sample' }) }));
vi.mock('@/lib/supabase/admin', () => ({ createSupabaseAdminClient: () => null }));

import TickerPage from '../page';

const notScanned = async (symbol: string) => {
  const page = (await TickerPage({ params: Promise.resolve({ symbol }), searchParams: Promise.resolve({}) })) as ReactElement<{
    children: ReactElement<{ retired?: boolean }>;
  }>;
  return page.props.children.props;
};

describe('Solo ticker page for a name Lyra stopped covering', () => {
  it('says it is no longer covered', async () => {
    expect((await notScanned('anss')).retired).toBe(true);
  });

  it('says an unknown name is only not scanned', async () => {
    expect((await notScanned('ZZZZ')).retired).toBe(false);
    expect((await notScanned('ZZZZ')).scannedCount).toBeUndefined();
  });
});
