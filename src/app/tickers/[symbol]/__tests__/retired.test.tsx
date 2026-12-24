/** A copy with no database still knows which names were retired by hand, and says so. */
import { Children, isValidElement, type ReactElement, type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { TickerNotScanned } from '@/components/TickerNotScanned';

vi.mock('@/lib/data', () => ({ getDashboardData: async () => ({ mode: 'solo', signals: [], tickers: [] }) }));
vi.mock('@/lib/intelligence-live', () => ({ getIntelligenceLive: async () => ({ feed: [], source: 'sample' }) }));
vi.mock('@/lib/calendar-live', () => ({ getCalendarEventsLive: async () => ({ events: [], source: 'sample' }) }));
vi.mock('@/lib/supabase/admin', () => ({ createSupabaseAdminClient: () => null }));
const lookup = vi.hoisted(() => vi.fn(async (): Promise<unknown> => null));
vi.mock('@/lib/market/quote', () => ({ lookupMarketQuote: lookup }));

import TickerPage from '../page';

const notScanned = async (symbol: string) => {
  const page = (await TickerPage({ params: Promise.resolve({ symbol }), searchParams: Promise.resolve({}) })) as ReactElement<{
    children: ReactNode;
  }>;
  const panel = Children.toArray(page.props.children).find(
    (child) => isValidElement(child) && child.type === TickerNotScanned,
  );
  if (!isValidElement<{ retired?: boolean; priceRead?: { valid: boolean } | null }>(panel)) throw new Error('TickerNotScanned missing');
  return panel.props;
};

describe('Solo ticker page for a name Lyra stopped covering', () => {
  it('says it is no longer covered', async () => {
    expect((await notScanned('anss')).retired).toBe(true);
  });

  it('says an unknown name is only not scanned', async () => {
    expect((await notScanned('ZZZZ')).retired).toBe(false);
  });

  it('keeps apart a symbol the price source has nothing under and a read that did not come back', async () => {
    // The source answered: it has nothing under this symbol.
    lookup.mockResolvedValueOnce({ valid: false, notFound: true, symbol: 'ZZZZ', price: null, error: 'No dated market price found for ZZZZ.' });
    expect((await notScanned('ZZZZ')).priceRead).toEqual({ valid: false });
    // The source did not answer (a timeout, a 429, a 5xx): the lookup gives "not valid" without that answer.
    lookup.mockResolvedValueOnce({ valid: false, symbol: 'CBA.AX', price: null, error: 'No dated market price found for CBA.AX.' });
    expect((await notScanned('CBA.AX')).priceRead).toBeNull();
    lookup.mockRejectedValueOnce(new Error('the lookup itself failed'));
    expect((await notScanned('ZZZZ')).priceRead).toBeNull();
  });
});
