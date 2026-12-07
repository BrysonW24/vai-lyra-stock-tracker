// @vitest-environment jsdom
/** Confirming what the chat offers to save: Solo keeps it in the browser and sends nothing; an account is sent it. */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const hoisted = vi.hoisted(() => ({ account: false, saved: vi.fn(async () => ({ id: 'local-1', quantity_delta: 25, fill_price: 200 })), holding: vi.fn(() => true), watched: vi.fn(() => true) }));
vi.mock('@/lib/local-portfolio', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/local-portfolio')>()),
  addLocalHolding: hoisted.holding,
}));
vi.mock('@/lib/local-watchlist', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/local-watchlist')>()),
  addLocalWatchItem: hoisted.watched,
}));
vi.mock('@/lib/supabase/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/supabase/client')>()),
  isSupabaseConfigured: () => hoisted.account,
}));
vi.mock('@/lib/account', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/account')>()),
  loadAi: () => ({ provider: 'openai', apiKey: 'test-key', model: 'test-model' }),
}));
vi.mock('@/lib/local-trades', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/local-trades')>()),
  addLocalTradeLog: hoisted.saved,
}));

import { ChatWidget } from '@/components/chat/ChatWidget';

const asked: string[] = [];
const reply = (body: unknown) => ({ status: 200, json: async () => body });

let offered: Record<string, unknown> = {};

async function confirmATrade() {
  render(<ChatWidget open onClose={() => {}} />);
  const box = screen.getByPlaceholderText(/Ask about your book/);
  fireEvent.change(box, { target: { value: 'I bought $5,000 of NVDA' } });
  fireEvent.click(screen.getByLabelText('Send'));
  fireEvent.click(await screen.findByText('Confirm', { selector: 'button' }));
}

describe('confirming a trade in the chat', () => {
  beforeEach(() => {
    asked.length = 0;
    hoisted.saved.mockClear();
    offered = { type: 'log_trade', symbol: 'NVDA', side: 'buy', notional: 5000 };
    Element.prototype.scrollTo = () => {};
    vi.stubGlobal('fetch', async (url: string) => {
      asked.push(url);
      if (url === '/api/ai/status') return reply({ hostedOpenAi: false, hostedOpenAiModel: '', sharedGoogle: false });
      if (url === '/api/ai/chat') return reply({ ok: true, text: 'I can log that.', action: offered });
      return reply({ ok: true, data: { id: 't1' } });
    });
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('in Solo saves it in the browser without a request to /api/trades', async () => {
    hoisted.account = false;
    await confirmATrade();
    await waitFor(() => expect(hoisted.saved).toHaveBeenCalledWith(expect.objectContaining({ symbol: 'NVDA', side: 'buy', notional: 5000 })));
    expect(asked).not.toContain('/api/trades');
    expect(await screen.findByText(/trade logged on this device/)).toBeTruthy();
  });

  it('with an account still sends it to /api/trades', async () => {
    hoisted.account = true;
    await confirmATrade();
    await waitFor(() => expect(asked).toContain('/api/trades'));
    expect(hoisted.saved).not.toHaveBeenCalled();
  });

  it.each([
    ['add_portfolio', '/api/portfolio', hoisted.holding],
    ['add_watchlist', '/api/watchlist', hoisted.watched],
  ])('%s: Solo makes no request to %s, an account still does', async (type, route, kept) => {
    offered = { type, symbol: 'NVDA' };
    hoisted.account = false;
    await confirmATrade();
    await waitFor(() => expect(kept).toHaveBeenCalled());
    expect(asked).not.toContain(route);

    cleanup();
    hoisted.account = true;
    await confirmATrade();
    await waitFor(() => expect(asked).toContain(route));
  });
});
