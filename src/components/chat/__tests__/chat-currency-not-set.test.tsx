// @vitest-environment jsdom
/**
 * A trade confirmed with no saved currency: the server answers 409 currency_not_set. The card says that
 * in words and offers a real "Set your currency" link, not "Nothing changed. Try again." (which would fail again).
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

vi.mock('@/lib/account', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/account')>()),
  loadAi: () => ({ provider: 'openai', apiKey: 'test-key', model: 'test-model' }),
}));
vi.mock('@/lib/account-save', () => ({
  accountSave: async () => Response.json({ ok: false, code: 'currency_not_set', error: 'raw server words' }, { status: 409 }),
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

it('shows the real reason and a link to set the currency', async () => {
  render(<ChatWidget open onClose={() => {}} />);
  fireEvent.change(screen.getByPlaceholderText(/Ask a /), { target: { value: 'I bought 10 shares of NVDA at $180' } });
  fireEvent.click(screen.getByLabelText('Send'));
  fireEvent.click(await screen.findByText('Confirm', { selector: 'button' }));
  expect(await screen.findByText(/Your currency isn't set, so this trade was not logged\./)).toBeTruthy();
  const link = screen.getByRole('link', { name: /Set your currency/ });
  expect(link.getAttribute('href')).toBe('/onboarding?beat=capital&only=1');
  expect(screen.queryByText('Try again')).toBeNull();
});
