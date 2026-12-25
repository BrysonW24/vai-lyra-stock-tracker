// @vitest-environment jsdom
/**
 * "Add to watchlist" on a stock's page for a visitor on Look around. Watchlist keeps a visitor's names on this device
 * and needs no account, so the button does the same. It used to ask the account, which could only answer "Sign in".
 */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TickerActions } from '@/components/tickers/TickerActions';
import { addLocalWatchItem, loadLocalWatchlist } from '@/lib/local-watchlist';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: () => {} }), usePathname: () => '/tickers/NVDA' }));
// The account site, as Production is.
vi.mock('@/lib/supabase/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/supabase/client')>()),
  isSupabaseConfigured: () => true,
}));

const sent = vi.fn();
const asked = () => sent.mock.calls.filter(([url]) => String(url).startsWith('/api/watchlist'));
const button = <TickerActions symbol="NVDA" watching={false} mode="supabase" />;

beforeEach(() => {
  installMemoryStorage();
  sent.mockReset();
  vi.stubGlobal('fetch', sent);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  document.cookie = 'lyra_demo=; path=/; max-age=0';
});

describe('Add to watchlist on Look around', () => {
  beforeEach(() => {
    document.cookie = 'lyra_demo=1; path=/';
    sent.mockImplementation(async () => new Response(JSON.stringify({ ok: false, error: 'Sign in to save your watchlist.' }), { status: 401 }));
  });

  it('keeps the name on this device, links to the list, and asks no account', async () => {
    render(button);
    fireEvent.click(screen.getByRole('button', { name: 'Add to watchlist' }));
    expect((await screen.findByRole('link', { name: 'On your watchlist' })).getAttribute('href')).toBe('/watchlist');
    expect(loadLocalWatchlist().map((item) => item.symbol)).toEqual(['NVDA']);
    expect(screen.getByRole('status').textContent).toBe('NVDA is on your watchlist.');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(asked()).toHaveLength(0);
  });

  it('says a name the visitor already keeps is on the list, with its level untouched', async () => {
    addLocalWatchItem({ symbol: 'NVDA', targetBuyPrice: 170 });
    render(button);
    await screen.findByRole('link', { name: 'On your watchlist' });
    expect(screen.queryByRole('button', { name: 'Add to watchlist' })).toBeNull();
    expect(loadLocalWatchlist()[0]?.targetBuyPrice).toBe(170);
  });
});

describe('Add to watchlist with an account', () => {
  it('goes to the account, and names left on this device are not read as the account\'s', async () => {
    addLocalWatchItem({ symbol: 'NVDA' });
    sent.mockImplementation(async () => new Response(JSON.stringify({ ok: true })));
    render(button);
    fireEvent.click(screen.getByRole('button', { name: 'Add to watchlist' }));
    await screen.findByRole('link', { name: 'On your watchlist' });
    await waitFor(() => expect(asked()).toHaveLength(1));
  });
});
