// @vitest-environment jsdom
/** Solo, typed shares and price: the device log takes them as typed, and nothing goes to /api/trades. */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { loadLocalTradeLogs } from '@/lib/local-trades';
import { parseTradeLogIntent } from '@/lib/trading/trade-intent';

vi.mock('@/lib/supabase/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/supabase/client')>()),
  isSupabaseConfigured: () => false,
}));
vi.mock('@/lib/account', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/account')>()),
  loadAi: () => ({ provider: 'openai', apiKey: 'test-key', model: 'test-model' }),
}));

import { ChatWidget } from '@/components/chat/ChatWidget';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('writes 10 shares at $180 to the device log without a request to /api/trades', async () => {
  const store = new Map<string, string>();
  Object.defineProperty(window, 'localStorage', {
    configurable: true,
    value: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    },
  });
  Element.prototype.scrollTo = () => {};
  const asked: string[] = [];
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    asked.push(url);
    if (url === '/api/ai/status') return Response.json({ freeAvailable: false, authenticated: false });
    // The quote differs from the typed price, so a fill at the quote would show.
    if (url === '/api/ticker-lookup') return Response.json({ valid: true, price: 195 });
    if (url === '/api/ai/chat') {
      // The card the route builds, from the same parser, for the words the reader sent.
      const sent = JSON.parse(String(init?.body)) as { messages: { content: string }[] };
      const trade = parseTradeLogIntent(sent.messages.at(-1)!.content)!;
      const action = { type: 'log_trade', symbol: trade.symbol, side: trade.side, notional: trade.notional, typedShares: trade.shares, typedPrice: trade.price };
      return Response.json({ ok: true, text: 'Check the card.', action });
    }
    return Response.json({ ok: false });
  });

  render(<ChatWidget open onClose={() => {}} />);
  const box = screen.getByPlaceholderText(/Ask about your book/);
  fireEvent.change(box, { target: { value: 'I bought 10 shares of NVDA at $180' } });
  fireEvent.click(screen.getByLabelText('Send'));
  fireEvent.click(await screen.findByText('Confirm', { selector: 'button' }));
  await screen.findByText(/Recorded 10 shares at \$180\./);

  expect(loadLocalTradeLogs()).toEqual([expect.objectContaining({ symbol: 'NVDA', side: 'buy', quantity_delta: 10, fill_price: 180, notional_value: 1800 })]);
  expect(asked).not.toContain('/api/trades');
});
