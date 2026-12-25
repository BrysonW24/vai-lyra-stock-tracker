// @vitest-environment jsdom
/** Audit V4-106 (row 449): each Solo watch rule row shows what the name costs now beside its level. */
import { cleanup, render, within } from '@testing-library/react';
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
    const rows = [...container.querySelectorAll<HTMLLIElement>('[data-watch-list] > li')];
    expect(rows).toHaveLength(2);
    // The price is the first figure on a row's second line.
    const first = rows.map((row) => within(row).getAllByRole('paragraph')[0].textContent);
    expect(first[0]).toMatch(/^US\$132\.82/);
    expect(first[1]).toMatch(/^Price unavailable/);
    expect(rows[0].textContent).toContain('your US$150 level');
    expect(within(rows[0]).getByLabelText(/your US\$150\.00 level/)).toBeTruthy();
    expect(rows[1].querySelector('[data-level-gap]')).toBeNull();
  });
});
