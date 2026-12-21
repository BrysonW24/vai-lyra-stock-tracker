// @vitest-environment jsdom
/** Solo: asking for a name this device already watches never replaces its row, and the price level with it. */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { addLocalWatchItem, loadLocalWatchlist } from '@/lib/local-watchlist';
import { offerText } from '@/lib/ai/action-offer';

vi.mock('@/lib/supabase/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/supabase/client')>()),
  isSupabaseConfigured: () => false,
}));
vi.mock('@/lib/account', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/account')>()),
  loadAi: () => ({ provider: 'openai', apiKey: 'test-key', model: 'test-model' }),
}));

import { ChatWidget } from '@/components/chat/ChatWidget';

beforeEach(() => {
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
  vi.stubGlobal('fetch', async (url: string) => {
    if (url === '/api/ai/status') return Response.json({ freeAvailable: false, authenticated: false });
    // The server cannot see this device's list, so it offers the card.
    const action = { type: 'add_watchlist' as const, symbol: 'ADBE' };
    if (url === '/api/ai/chat') return Response.json({ ok: true, text: offerText(action), action: { ...action, score: null } });
    // A site with no accounts saves nothing itself.
    return Response.json({ ok: false, demo: true });
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const ask = () => {
  render(<ChatWidget open onClose={() => {}} />);
  fireEvent.change(screen.getByPlaceholderText(/Ask a /), { target: { value: 'Add ADBE to my watchlist' } });
  fireEvent.click(screen.getByLabelText('Send'));
};

it('says the name is already there, with no card, and keeps the level', async () => {
  addLocalWatchItem({ symbol: 'ADBE', targetBuyPrice: 300 });
  ask();
  await screen.findByText('ADBE is already on your watchlist.');
  expect(screen.queryByText('Confirm', { selector: 'button' })).toBeNull();
  expect(loadLocalWatchlist()).toEqual([expect.objectContaining({ symbol: 'ADBE', targetBuyPrice: 300 })]);
});

it('offers the card for a new name, and saves it only on Confirm', async () => {
  ask();
  const confirm = await screen.findByText('Confirm', { selector: 'button' });
  expect(loadLocalWatchlist()).toEqual([]);
  fireEvent.click(confirm);
  await screen.findByText('ADBE is on your watchlist.');
  expect(loadLocalWatchlist().map((item) => item.symbol)).toEqual(['ADBE']);
});
