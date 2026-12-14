// @vitest-environment jsdom
/** Audit V4-106 (row 449): each Solo watch rule row shows what the name costs now beside its level. */
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/supabase/client', () => ({ isSupabaseConfigured: () => false, createSupabaseBrowserClient: () => null }));
vi.mock('@/lib/use-solo-quotes', () => ({ useSoloQuotes: () => ({ NVDA: { price: 132.82, currency: 'USD' } }) }));
vi.mock('@/lib/use-split-history', () => ({ useSplitHistory: () => () => ({ splits: [] }) }));
vi.mock('@/lib/local-watchlist', async (orig) => ({
  ...(await orig<typeof import('@/lib/local-watchlist')>()),
  loadLocalWatchlist: () => [
    { symbol: 'NVDA', targetBuyPrice: 150 },
    { symbol: 'AMD' },
  ],
}));

import { WatchTriggers } from '@/components/watchlist/WatchTriggers';

afterEach(cleanup);

describe('Solo watch rule rows', () => {
  it('show a price only where one was read, beside the level', () => {
    const { container } = render(<WatchTriggers rows={[]} signals={[]} soloMode simple />);
    const rows = [...container.querySelectorAll('[data-watch-row]')];
    expect(rows).toHaveLength(2);
    const prices = [...container.querySelectorAll('[data-row-price]')].map((n) => n.textContent);
    expect(prices).toHaveLength(1);
    expect(prices[0]).toMatch(/132\.82/);
    expect(rows[0].textContent).toMatch(/your .*150\.00 level/);
    expect(rows[1].textContent).toContain('Price unavailable');
  });
});
