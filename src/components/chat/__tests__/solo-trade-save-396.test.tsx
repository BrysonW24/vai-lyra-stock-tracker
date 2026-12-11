// @vitest-environment jsdom
/** Row 396 (V9-S054): on Solo the saved trade is the one the card showed - its fee, its day, and a cost that is not a false gain. */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TradeLogView } from '@/components/trades/TradeLogView';
import { ChatWidget } from '@/components/chat/ChatWidget';
import { loadLocalHoldings } from '@/lib/local-portfolio';
import { loadLocalTradeLogs } from '@/lib/local-trades';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

vi.mock('@/lib/supabase/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/supabase/client')>()),
  isSupabaseConfigured: () => false,
}));

beforeEach(() => installMemoryStorage());
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('Solo chat trade: card to stored trade', () => {
  it('stores the typed fee and day, and takes the fee out of cash', async () => {
    Element.prototype.scrollTo = () => {};
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      if (url === '/api/ai/status') return Response.json({ freeAvailable: true, authenticated: false });
      if (url === '/api/trades') return Response.json({ ok: false, demo: true });
      if (url === '/api/ticker-lookup') return Response.json({ valid: true, price: 125 });
      return Response.json({ ok: true, text: 'Check the card.', action: { type: 'log_trade', symbol: 'AMD', side: 'buy', notional: 360, typedShares: 3, typedPrice: 120, typedFee: 5, typedDate: '2026-12-02' } });
    }));
    render(<ChatWidget open onClose={() => {}} />);
    const box = await screen.findByPlaceholderText(/Ask about/);
    fireEvent.change(box, { target: { value: 'I bought 3 AMD at 120 with a $5 fee on 2 December 2026' } });
    fireEvent.keyDown(box, { key: 'Enter' });
    await screen.findByText('Check the card.');
    fireEvent.click(screen.getByText('Confirm', { selector: 'button' }));
    await screen.findByText(/Recorded 3 shares/);

    const [log] = loadLocalTradeLogs();
    expect(log).toMatchObject({ symbol: 'AMD', fee: 5, traded_on: '2026-12-02', fill_price: 120 });
    expect(log.cash_delta).toBe(-365);
    const holding = loadLocalHoldings().find((h) => h.symbol === 'AMD');
    expect(holding).toMatchObject({ quantity: 3, averageBuyPrice: 120, brokerageFee: 5, purchaseDate: '2026-12-02' });

    // And the Trade log says what was stored: the fee is in "Cash out" and the day is the one typed, not today.
    cleanup();
    render(<TradeLogView />);
    expect(await screen.findByText('$365.00')).toBeTruthy();
    expect(screen.queryByText('$360.00')).toBeNull();
    expect(screen.getAllByText(/Wed 2 Dec/).length).toBeGreaterThan(0);
  });
});
