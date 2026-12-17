// @vitest-environment jsdom
/**
 * Migration 116: an account with no currency saved gets its trade logged with the cash left alone, and
 * the server says why. The card shows that reason under the logged line, so nobody thinks cash was taken.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const REASON = 'Your account has no currency saved, so Lyra logged the trade and left your available cash as it was. Set your currency in Your money to keep your cash in step.';
const saved = vi.hoisted(() => ({ data: {} as Record<string, unknown> }));

vi.mock('@/lib/account', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/account')>()),
  loadAi: () => ({ provider: 'openai', apiKey: 'test-key', model: 'test-model' }),
}));
vi.mock('@/lib/account-save', () => ({
  accountSave: async () => Response.json({ ok: true, data: saved.data }),
}));

import { ChatWidget } from '@/components/chat/ChatWidget';

beforeEach(() => {
  const store = new Map<string, string>();
  Object.defineProperty(window, 'localStorage', {
    configurable: true,
    value: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) },
  });
  Element.prototype.scrollTo = () => {};
  vi.stubGlobal('fetch', async (url: string) => {
    if (url === '/api/ai/status') return Response.json({ freeAvailable: false, authenticated: false });
    if (url === '/api/ticker-lookup') return Response.json({ valid: true, price: 180, currency: 'USD' });
    if (url === '/api/ai/chat') return Response.json({ ok: true, text: 'Check the card.', action: { type: 'log_trade', symbol: 'NVDA', side: 'buy', notional: 1800, typedShares: '10', typedPrice: '180' } });
    return Response.json({ ok: false });
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const confirmTrade = async () => {
  render(<ChatWidget open onClose={() => {}} />);
  fireEvent.change(screen.getByPlaceholderText(/Ask a /), { target: { value: 'I bought 10 shares of NVDA at $180' } });
  fireEvent.click(screen.getByLabelText('Send'));
  fireEvent.click(await screen.findByText('Confirm', { selector: 'button' }));
};

it('says the cash was left alone when the account has no currency saved', async () => {
  saved.data = { id: 't1', quantity: 10, fillPrice: 180, currency: 'USD', cashKept: true, reason: REASON };
  await confirmTrade();
  const line = await screen.findByText(/NVDA trade logged\./);
  expect(line.textContent).toContain(REASON);
  expect(line.textContent).toMatch(/^NVDA trade logged\. Recorded /);
  expect(line.textContent).not.toContain('Cash and holdings updated');
});

it('adds no such line when the cash was taken as usual', async () => {
  saved.data = { id: 't2', quantity: 10, fillPrice: 180, currency: 'USD', cashKept: false, reason: null };
  await confirmTrade();
  const line = await screen.findByText(/NVDA trade logged\./);
  expect(line.textContent).toContain('NVDA trade logged. Cash and holdings updated.');
  expect(line.textContent).not.toContain('left your available cash as it was');
});
