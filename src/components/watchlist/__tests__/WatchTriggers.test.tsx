// @vitest-environment jsdom
/** Solo's trigger table was hardcoded to [] - the rules saved on the device never reached it. */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WatchTriggers } from '@/components/watchlist/WatchTriggers';
import type { SignalRow } from '@/types/scanner';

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
    expect(screen.getByText(/No names with a target price yet/)).toBeTruthy();
  });
});
