// @vitest-environment jsdom
/**
 * Watchlist on Look around: a short sample list that says it is one, until the visitor adds a name. Their name is kept
 * on this device, as a holding is, and from then on the list is theirs.
 */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TourWatchlist } from '@/components/watchlist/TourWatchlist';
import { addLocalWatchItem, loadLocalWatchlist, removeLocalWatchItem } from '@/lib/local-watchlist';
import type { WatchlistRow } from '@/types/scanner';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: () => {} }) }));
vi.mock('@/lib/supabase/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/supabase/client')>()),
  isSupabaseConfigured: () => true,
}));
vi.mock('@/lib/use-split-history', () => ({ useSplitHistory: () => () => ({ splits: [] }) }));
vi.mock('@/lib/request-quote', () => ({
  requestTickerLookup: async (symbol: string) => new Response(JSON.stringify({ valid: true, symbol, price: 120, currency: 'USD' })),
}));

const MSFT = {
  symbol: 'MSFT', companyName: 'Microsoft Corporation', category: 'Software', targetBuyZone: null, currentPrice: 500, dayChangePct: 1,
  distanceToTarget: Number.NaN, signalScore: 81, scoreDelta: 0, signalStatus: 'no_signal', triggerState: 'not_ready', targetSignalScore: 75,
  scanned: true, rsi: 55, macdHistogram: 1, volumeRatio: 1, alertStatus: '', notes: '',
  explanation: { action: 'hold', triggeredBecause: [], missingConfirmation: [], riskNotes: [] },
} as unknown as WatchlistRow;
const list = <TourWatchlist sample={[MSFT]} signals={[]} simple start="sample" />;
const sent = vi.fn();

beforeEach(() => {
  installMemoryStorage();
  document.cookie = 'lyra_demo=1; path=/';
  sent.mockReset().mockImplementation(async () => new Response(JSON.stringify({ ok: false, error: 'Sign in to save your watchlist.' }), { status: 401 }));
  vi.stubGlobal('fetch', sent);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  for (const name of ['lyra_demo', 'lyra_tour_names']) document.cookie = `${name}=; path=/; max-age=0`;
});

describe('Watchlist on Look around', () => {
  it('opens on the sample, says so, and gives a sample name nothing to edit, remove or be told about', () => {
    render(list);
    expect(screen.getByText('Sample')).toBeTruthy();
    expect(screen.getAllByText('MSFT').length).toBeGreaterThan(0);
    for (const row of document.querySelectorAll('[aria-expanded="false"]')) fireEvent.click(row);
    expect(screen.queryByRole('button', { name: /Edit watch rule|Stop watching|Alert me/ })).toBeNull();
    expect(document.body.textContent).not.toMatch(/your level is|your 75/i);
    // The mark keeps a reader sent to the form by a link in place while the prices above load (HashLinkHistory).
    expect(document.querySelector('#watch-rule[data-holds-place]')).not.toBeNull();
  });

  it('a name added here is kept on this device, and the list is then the visitor\'s own with no sample left', async () => {
    render(list);
    fireEvent.change(screen.getByRole('textbox', { name: /Ticker/ }), { target: { value: 'AMD' } });
    fireEvent.submit(document.querySelector('#watch-rule form')!);
    await waitFor(() => expect(loadLocalWatchlist().map((item) => item.symbol)).toEqual(['AMD']));
    expect((await screen.findAllByText('AMD')).length).toBeGreaterThan(0);
    expect(screen.queryByText('MSFT')).toBeNull();
    expect(screen.queryByText('Sample')).toBeNull();
    // Nothing was asked of an account that is not there.
    expect(sent.mock.calls.filter(([url]) => String(url).startsWith('/api/watchlist'))).toHaveLength(0);
  });

  it('names picked in setup are here from the start, and removing the last one shows the sample again', async () => {
    addLocalWatchItem({ symbol: 'AMD' });
    render(<TourWatchlist sample={[MSFT]} signals={[]} simple start="mine" />);
    expect((await screen.findAllByText('AMD')).length).toBeGreaterThan(0);
    expect(document.cookie).toContain('lyra_tour_names=mine');
    // The scores are the scan's, not worked out on this device.
    expect(screen.queryByText(/recomputed from daily prices/)).toBeNull();
    removeLocalWatchItem('AMD');
    expect((await screen.findAllByText('MSFT')).length).toBeGreaterThan(0);
    expect(screen.getByText('Sample')).toBeTruthy();
  });
});
