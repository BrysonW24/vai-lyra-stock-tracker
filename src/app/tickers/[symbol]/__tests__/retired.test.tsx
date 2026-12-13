/** A copy with no database still knows which names were retired by hand, and says so. */
import type { ReactElement } from 'react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/data', () => ({ getDashboardData: async () => ({ mode: 'solo', signals: [], tickers: [] }) }));
vi.mock('@/lib/intelligence-live', () => ({ getIntelligenceLive: async () => ({ feed: [], source: 'sample' }) }));
vi.mock('@/lib/calendar-live', () => ({ getCalendarEventsLive: async () => ({ events: [], source: 'sample' }) }));
vi.mock('@/lib/supabase/admin', () => ({ createSupabaseAdminClient: () => null }));
vi.mock('@/lib/market/quote', () => ({ lookupMarketQuote: async () => null }));

import TickerPage from '../page';
import { TickerNotScanned } from '@/components/TickerNotScanned';

const notScanned = async (symbol: string) => {
  const page = (await TickerPage({ params: Promise.resolve({ symbol }), searchParams: Promise.resolve({}) })) as ReactElement<{
    children: ReactElement[];
  }>;
  const destination = page.props.children.find((child) => child.type === TickerNotScanned);
  expect(destination).toBeDefined();
  return destination!.props as { retired?: boolean; scannedCount: number; listedCount?: number };
};

describe('Solo ticker page for a name Lyra stopped covering', () => {
  it('says it is no longer covered', async () => {
    expect((await notScanned('anss')).retired).toBe(true);
  });

  it('says an unknown name is only not scanned', async () => {
    const unknown = await notScanned('ZZZZ');
    expect(unknown.retired).toBe(false);
    expect(unknown.scannedCount).toBe(0);
    expect(unknown.listedCount).toBeUndefined();
  });
});
