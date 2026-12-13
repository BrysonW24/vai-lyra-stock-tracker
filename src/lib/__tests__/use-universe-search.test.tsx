// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SuggestionNote } from '@/components/SuggestionNote';
import { useUniverseSearch } from '@/lib/use-universe-search';

vi.mock('@/lib/supabase/client', () => ({ isSupabaseConfigured: () => true }));

function List({ query }: { query: string }) {
  const found = useUniverseSearch(query, 5);
  return (
    <ul>
      {found.map((s) => (
        <li key={s.symbol}>
          {s.symbol}
          <SuggestionNote stock={s} />
        </li>
      ))}
    </ul>
  );
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('the type-ahead says which names are only priced', () => {
  it('tells a reader that CBA.AX is held and priced but not scored', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) =>
        String(url).includes('names-scored')
          ? { ok: true, json: async () => ({ symbols: ['NVDA', 'AAPL'] }) }
          : { ok: true, json: async () => ({ stocks: [{ symbol: 'CBA.AX', name: 'Commonwealth Bank' }] }) },
      ),
    );
    render(<List query="cba" />);
    await waitFor(() => expect(screen.getByText(/priced, not scored yet/i)).toBeTruthy());
  });

  it('claims nothing when no live scan can say which names are scored', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({ symbols: null, stocks: [] }) })));
    render(<List query="nvda" />);
    await screen.findByText(/NVDA/);
    expect(screen.queryByText(/not scored yet/i)).toBeNull();
  });
});
