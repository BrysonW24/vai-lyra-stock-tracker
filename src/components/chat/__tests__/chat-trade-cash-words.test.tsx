// @vitest-environment jsdom
/**
 * Solo chat trade against cash saved in AUD: the done line says only what happened - the amount
 * taken at a named rate and day, or that the cash was left alone - never "Cash and holdings updated"
 * beside "your cash was not changed". Undo says what it did, and a double tap logs one trade.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { addLocalTradeLog, loadLocalTradeLogs } from '@/lib/local-trades';
import { loadOnboardingSummary, saveOnboardingSummary } from '@/lib/onboarding-summary';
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

let audPerUsd: number | null;
beforeEach(() => {
  const store = new Map<string, string>();
  Object.defineProperty(window, 'localStorage', {
    configurable: true,
    value: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) },
  });
  Element.prototype.scrollTo = () => {};
  saveOnboardingSummary({ onboarded: true, tradedBefore: 'yes', portfolioCount: 0, watchlistCount: 0, capital: { baseCurrency: 'AUD', cashAvailable: 10_000 } });
  audPerUsd = 1.544;
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (url === '/api/ai/status') return Response.json({ freeAvailable: false, authenticated: false });
    if (url === '/api/ticker-lookup') return Response.json({ valid: true, price: 180, currency: 'USD' });
    if (url === '/api/portfolio/fx') return Response.json({ audPerUsd, rateSession: audPerUsd ? '2026-07-17' : null });
    if (url === '/api/ai/chat') {
      const sent = JSON.parse(String(init?.body)) as { messages: { content: string }[] };
      const trade = parseTradeLogIntent(sent.messages.at(-1)!.content)!;
      return Response.json({ ok: true, text: 'Check the card.', action: { type: 'log_trade', symbol: trade.symbol, side: trade.side, notional: trade.notional, typedShares: trade.shares, typedPrice: trade.price } });
    }
    return Response.json({ ok: false });
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

async function confirmBuy(taps = 1) {
  render(<ChatWidget open onClose={() => {}} />);
  fireEvent.change(screen.getByPlaceholderText(/Ask a /), { target: { value: 'I bought 10 shares of NVDA at $180' } });
  fireEvent.click(screen.getByLabelText('Send'));
  const confirm = await screen.findByText('Confirm', { selector: 'button' });
  for (let t = 0; t < taps; t += 1) fireEvent.click(confirm);
  return (await screen.findByText(/Recorded 10 shares at US\$180\./)).textContent!.replace(/\s+/g, ' ');
}

it('names the amount taken, the rate and its day', async () => {
  const line = await confirmBuy();
  expect(line).toContain('NVDA trade logged on this device. Holdings updated.');
  expect(line).toContain('Took A$2,779.20 from your cash at 1.544 AUD per USD, the rate of Fri 17 Jul.');
  expect(line).not.toMatch(/Cash and holdings updated|not changed/);
  expect(loadOnboardingSummary()?.capital?.cashAvailable).toBe(7220.8);
});

it('says only that the cash was left alone when there is no rate', async () => {
  audPerUsd = null;
  const line = await confirmBuy();
  expect(line).toContain('Lyra could not convert USD to AUD, so your cash was not changed.');
  expect(line).not.toMatch(/Cash and holdings updated|Took /);
});

it('says on undo that the cash was left alone once the saved cash changed currency', async () => {
  await confirmBuy();
  saveOnboardingSummary({ onboarded: true, tradedBefore: 'yes', portfolioCount: 0, watchlistCount: 0, capital: { baseCurrency: 'USD', cashAvailable: 7220.8 } });
  fireEvent.click(screen.getByRole('button', { name: /Undo/ }));
  const undone = (await screen.findByText(/Undone\./)).textContent!.replace(/\s+/g, ' ');
  expect(undone).toContain('Your saved cash is now in USD, not AUD as when this was logged, so Lyra did not change it.');
  expect(undone).not.toContain('Took ');
  expect(loadOnboardingSummary()?.capital?.cashAvailable).toBe(7220.8);
});

it('logs one trade for a double tap on Confirm', async () => {
  await confirmBuy(2);
  expect(loadLocalTradeLogs()).toHaveLength(1);
});

it('keeps the logged line when an undo is refused, and says the refusal on its own', async () => {
  await confirmBuy();
  // A newer NVDA trade is logged after this card, so this card's trade cannot be undone first.
  await addLocalTradeLog({ side: 'buy', symbol: 'NVDA', notional: 0, shares: 1, price: 180 });
  fireEvent.click(screen.getByRole('button', { name: /Undo/ }));
  const line = (await screen.findByText(/Undo NVDA trades in reverse order/)).textContent!.replace(/\s+/g, ' ');
  expect(line).toContain('Took A$2,779.20 from your cash at 1.544 AUD per USD, the rate of Fri 17 Jul.');
  expect(line).toContain('Recorded 10 shares at US$180.');
});

it('names the currency of the recorded price', async () => {
  const line = await confirmBuy();
  expect(line).toContain('Recorded 10 shares at US$180.');
  expect(line).not.toMatch(/at \$180/);
});
