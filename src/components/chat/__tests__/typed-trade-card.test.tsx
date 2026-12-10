// @vitest-environment jsdom
/** The confirm card says the typed count and price, and Confirm sends exactly those. */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ChatWidget } from '@/components/chat/ChatWidget';

// These cases are about what is posted, so they run as a deploy with accounts: Solo posts no trade.
vi.mock('@/lib/supabase/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/supabase/client')>()),
  isSupabaseConfigured: () => true,
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** Says one trade, with the reply and the log's answer stubbed, up to the confirm card. */
async function toCard(action: Record<string, unknown>, logged: Record<string, unknown>) {
  const saved: unknown[] = [];
  Element.prototype.scrollTo = () => {};
  Object.defineProperty(window, 'localStorage', { configurable: true, value: { getItem: () => null, setItem: () => {}, removeItem: () => {} } });
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    if (url === '/api/ai/status') return Response.json({ freeAvailable: true, authenticated: false });
    if (url === '/api/trades') {
      saved.push(JSON.parse(String(init?.body)));
      return Response.json({ ok: true, data: logged });
    }
    return Response.json({ ok: true, text: 'Check the card.', action: { type: 'log_trade', symbol: 'NVDA', side: 'buy', ...action } });
  }));

  render(<ChatWidget open onClose={() => {}} />);
  await screen.findByText(/Free answers are written by/);
  const box = screen.getByPlaceholderText(/Ask about your book/);
  fireEvent.change(box, { target: { value: 'log it' } });
  fireEvent.keyDown(box, { key: 'Enter' });
  await screen.findByText('Check the card.');
  return saved;
}
const confirm = () => fireEvent.click(screen.getByText('Confirm', { selector: 'button' }));

describe('ChatWidget trade card', () => {
  it('says the typed count and price before and after Confirm, and posts them', async () => {
    const saved = await toCard({ notional: 123.5, typedShares: 1000, typedPrice: 0.1235 }, { id: 'log-1', quantity: 1000, fillPrice: 0.1235 });
    expect(screen.getByText("Records 1,000 shares at $0.1235, with today's date.")).toBeTruthy();
    confirm();
    await screen.findByText(/Recorded 1,000 shares at \$0\.1235\./);
    expect(saved[0]).toMatchObject({ symbol: 'NVDA', notional: 123.5, shares: 1000, price: 0.1235 });
  });

  it('says what an amount will record when the preview quote failed, then what it did', async () => {
    await toCard({ notional: 500 }, { id: 'log-2', quantity: 2.5, fillPrice: 200 });
    expect(screen.getByText("Records $500 with today's date. The share count is worked out from the price when you confirm.")).toBeTruthy();
    confirm();
    await screen.findByText(/Recorded 2\.5 shares at \$200\./);
  });

  it('says about how many shares when there is a preview', async () => {
    await toCard({ notional: 500, estShares: 2.5, estPrice: 200 }, {});
    expect(screen.getByText("Records $500 with today's date: about 2.5 shares at $200. The price is checked again when you confirm.")).toBeTruthy();
  });

  it('names the quote source the server gave, and says only "quote" when it gave none', async () => {
    await toCard({ notional: 500, estShares: 2.5, estPrice: 200, estPriceAsOf: '2026-12-10T21:00:00Z', estPriceSource: 'Some Feed' }, {});
    expect(screen.getByText(/about 2\.5 shares at \$200 \(Some Feed quote, /)).toBeTruthy();
    cleanup();
    await toCard({ notional: 500, estShares: 2.5, estPrice: 200, estPriceAsOf: '2026-12-10T21:00:00Z' }, {});
    expect(screen.getByText(/about 2\.5 shares at \$200 \(quote, /)).toBeTruthy();
    expect(document.body.textContent).not.toContain('Yahoo');
  });

  it('gives the Open trade log link and Undo a 44px hit area on a phone', async () => {
    await toCard({ notional: 500, estShares: 2.5, estPrice: 200 }, { id: 'log-3', quantity: 2.5, fillPrice: 200 });
    confirm();
    const link = await screen.findByText(/Open trade log/);
    expect(link.closest('a')?.className).toMatch(/max-sm:min-h-\[44px\]/);
    expect(screen.getByText('Undo').closest('button')?.className).toMatch(/max-sm:min-h-\[44px\]/);
  });

  it('posts the fee, the day and the reader\'s zone to /api/trades (row 396)', async () => {
    const saved = await toCard({ notional: 600, typedShares: 5, typedPrice: 120, typedFee: 9.5, typedDate: '2026-12-02' }, { id: 'log-3', quantity: 5, fillPrice: 120 });
    confirm();
    await screen.findByText(/Recorded 5 shares/);
    expect(saved[0]).toMatchObject({ symbol: 'NVDA', shares: 5, price: 120, fee: 9.5, tradedOn: '2026-12-02', timezone: Intl.DateTimeFormat().resolvedOptions().timeZone });
  });
});
