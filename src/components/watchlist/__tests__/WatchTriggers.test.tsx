// @vitest-environment jsdom
/** Solo's trigger table was hardcoded to [] - the rules saved on the device never reached it. */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WatchTriggers } from '@/components/watchlist/WatchTriggers';
import type { SignalRow, WatchlistRow } from '@/types/scanner';

vi.mock('@/components/TickerLogo', () => ({ TickerLogo: () => null }));

const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  Object.defineProperty(window, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => void store.set(key, value),
      removeItem: (key: string) => void store.delete(key),
    },
  });
  vi.stubGlobal('fetch', vi.fn(async () => ({ json: async () => ({ valid: true, price: 44, currency: 'AUD' }) })));
});

describe('WatchTriggers on an account (row 479)', () => {
  it('names the stored alert scan score separately from the name-page setup score', () => {
    const row = {
      symbol: 'NVDA', companyName: 'Nvidia', currentPrice: 120, targetBuyZone: null,
      targetSignalScore: 75, signalScore: 73, alertScanScore: 88, scoreDelta: 2,
      triggerState: 'triggered', signalStatus: 'watchlist_setup', scanned: true,
    } as unknown as WatchlistRow;
    render(<WatchTriggers rows={[row]} signals={[]} soloMode={false} />);
    expect(screen.getAllByText('Alert scan 88')).toHaveLength(2); // table and phone
    expect(screen.getAllByText(/73/).length).toBeGreaterThan(0);
    expect(screen.getAllByText('triggered').length).toBeGreaterThan(0);
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('WatchTriggers in Solo', () => {
  it('shows the rules saved on this device, priced, in their own currency', async () => {
    const { addLocalWatchItem } = await import('@/lib/local-watchlist');
    addLocalWatchItem({ symbol: 'BHP.AX', targetBuyPrice: 40 });
    render(<WatchTriggers rows={[]} signals={[] as SignalRow[]} soloMode />);
    expect((await screen.findAllByText('BHP.AX')).length).toBeGreaterThan(0);
    expect((await screen.findAllByText(/A\$44\.00/)).length).toBeGreaterThan(0);
  });

  it('says there is nothing rather than showing an empty table', () => {
    render(<WatchTriggers rows={[]} signals={[] as SignalRow[]} soloMode />);
    expect(screen.getByText('Not watching anything yet.')).toBeTruthy();
    expect(screen.getByText('Add a ticker below to follow its price and score.')).toBeTruthy();
  });

  it('keeps a name saved with no price level on the list, with no level line', async () => {
    const { addLocalWatchItem } = await import('@/lib/local-watchlist');
    addLocalWatchItem({ symbol: 'BHP.AX' });
    const { container } = render(<WatchTriggers rows={[]} signals={[] as SignalRow[]} soloMode simple />);
    expect((await screen.findAllByText('BHP.AX')).length).toBeGreaterThan(0);
    const row = container.querySelector('[data-watch-list] > li')!;
    expect(row.querySelector('[data-level-gap]')).toBeNull();
    expect(row.textContent).not.toMatch(/target|not ready/);
  });
});
