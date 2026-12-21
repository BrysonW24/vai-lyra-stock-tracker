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
let portfolioPayload: unknown;
const reply = (body: unknown) => ({ status: 200, json: async () => body });

let offered: Record<string, unknown> = {};

async function confirmATrade() {
  render(<ChatWidget open onClose={() => {}} />);
  const box = screen.getByPlaceholderText(/Ask a /);
  fireEvent.change(box, { target: { value: 'I bought $5,000 of NVDA' } });
  fireEvent.click(screen.getByLabelText('Send'));
  const confirm = await screen.findByText('Confirm', { selector: 'button' });
  if (offered.type === 'add_portfolio') {
    fireEvent.change(screen.getByLabelText('Quantity'), { target: { value: '.25' } });
    fireEvent.change(screen.getByLabelText('Buy price'), { target: { value: '120.50' } });
  }
  if (offered.type === 'log_trade') {
    fireEvent.change(screen.getByLabelText('Shares'), { target: { value: '25' } });
    fireEvent.change(screen.getByLabelText('Price per share'), { target: { value: '200' } });
  }
  fireEvent.click(confirm);
}

describe('confirming a trade in the chat', () => {
  beforeEach(() => {
    asked.length = 0;
    portfolioPayload = undefined;
    hoisted.saved.mockClear();
    offered = { type: 'log_trade', symbol: 'NVDA', side: 'buy', notional: 5000 };
    Element.prototype.scrollTo = () => {};
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      asked.push(url);
      if (url === '/api/portfolio') portfolioPayload = JSON.parse(String(init?.body));
      if (url === '/api/ai/status') return reply({ hostedOpenAi: false, hostedOpenAiModel: '', sharedGoogle: false });
      if (url === '/api/ai/chat') return reply({ ok: true, text: 'I can log that.', action: offered });
      if (url === '/api/ticker-lookup') return Response.json({ valid: true, symbol: 'NVDA', price: 120.5 });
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
    await waitFor(() => expect(hoisted.saved).toHaveBeenCalledWith(expect.objectContaining({ symbol: 'NVDA', side: 'buy', notional: 5000, shares: 25, price: 200 })));
    expect(asked).not.toContain('/api/trades');
    expect(await screen.findByText(/trade logged on this device/)).toBeTruthy();
  });

  it('with an account still sends it to /api/trades', async () => {
    hoisted.account = true;
    await confirmATrade();
    await waitFor(() => expect(asked).toContain('/api/trades'));
    expect(hoisted.saved).not.toHaveBeenCalled();
  });

  it.each([false, true])('preserves invalid drafts and blocks holding confirmation (account=%s)', async (account) => {
    hoisted.account = account;
    hoisted.holding.mockClear();
    offered = { type: 'add_portfolio', symbol: 'NVDA' };
    render(<ChatWidget open onClose={() => {}} />);
    fireEvent.change(screen.getByPlaceholderText(/Ask a /), { target: { value: 'Add NVDA to my portfolio' } });
    fireEvent.click(screen.getByLabelText('Send'));
    const confirm = await screen.findByText('Confirm', { selector: 'button' });
    const qty = screen.getByLabelText<HTMLInputElement>('Quantity');
    const price = screen.getByLabelText<HTMLInputElement>('Buy price');
    // Confirm stays dim while a figure is missing, and the line under that box says which.
    for (const [quantity, buyPrice, line] of [['', '120', 'Enter how many shares you hold.'], ['0', '120', 'Enter how many shares you hold.'], ['.25', '', 'Enter the price you paid.'], ['.25', '0', 'Enter the price you paid.'], ['.25', '-', 'Enter the price you paid.']]) {
      fireEvent.change(qty, { target: { value: quantity } });
      fireEvent.change(price, { target: { value: buyPrice } });
      fireEvent.click(confirm);
      expect((confirm as HTMLButtonElement).disabled).toBe(true);
      expect(screen.getByText(line, { selector: '[role="alert"]' })).toBeTruthy();
      expect(qty.value).toBe(quantity);
      expect(price.value).toBe(buyPrice);
      expect(asked).not.toContain('/api/portfolio');
      expect(hoisted.holding).not.toHaveBeenCalled();
    }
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
    if (type === 'add_portfolio') {
      const expected = { symbol: 'NVDA', quantity: 0.25, averageBuyPrice: 120.5 };
      expect(hoisted.holding).toHaveBeenCalledWith(expected);
      // An Ask add tells the server it came from Ask, so Changes Lyra made can list it.
      expect(portfolioPayload).toEqual({ ...expected, source: 'chat' });
    }
  });
});
