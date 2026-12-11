// @vitest-environment jsdom
/** A Solo name added with no target is a row in "Your watch rules", not in the trigger table: it says so there (row 560). */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { addLocalWatchItem } from '@/lib/local-watchlist';
import { LocalWatchRules } from '@/components/watchlist/LocalWatchRules';
import { outsideScan, SOLO_NOT_SCORED_NOTE } from '@/lib/solo-not-scored';

vi.mock('@/lib/use-split-history', () => ({ useSplitHistory: () => () => undefined }));
vi.mock('@/lib/use-solo-quotes', () => ({ useSoloQuotes: () => ({ 'BHP.AX': { price: 56.1, currency: 'AUD', changePercent: 1.5, asOf: '2026-12-11T05:00:00Z' } }) }));
vi.mock('@/lib/supabase/client', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/supabase/client')>()), isSupabaseConfigured: () => false }));

afterEach(() => cleanup());

function device() {
  const kept = new Map<string, string>();
  Object.defineProperty(window, 'localStorage', {
    configurable: true,
    value: { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) },
  });
}

describe('Your watch rules on Solo', () => {
  it('knows which names are outside the scan from one helper', () => {
    expect(outsideScan('cost')).toBe(true);
    expect(outsideScan(' NVDA ')).toBe(false);
  });

  it('says a name added with no target price is priced but not scored', async () => {
    device();
    addLocalWatchItem({ symbol: 'COST' });
    const { container } = render(<LocalWatchRules />);
    await waitFor(() => expect(container.textContent).toContain('COST'));
    expect(container.textContent).toContain(SOLO_NOT_SCORED_NOTE);
    expect(container.textContent).toContain('priced, not scored');
  });

  it('says nothing when every name is in the scan', async () => {
    device();
    addLocalWatchItem({ symbol: 'NVDA' });
    const { container } = render(<LocalWatchRules />);
    await waitFor(() => expect(container.textContent).toContain('NVDA'));
    expect(container.textContent).not.toContain('not scored');
  });

  it('shows priced row context and opens the saved level for editing', async () => {
    device();
    addLocalWatchItem({ symbol: 'BHP.AX', targetBuyPrice: 50, targetSignalScore: 70 });
    const seen: unknown[] = [];
    window.addEventListener('lyra:watchlist-edit', (event) => seen.push((event as CustomEvent).detail), { once: true });
    render(<LocalWatchRules signals={[{ symbol: 'BHP.AX', companyName: 'BHP Group' } as never]} />);
    const edit = await screen.findByRole('button', { name: 'Edit watch rule for BHP.AX' });
    expect(edit.textContent).toContain('BHP Group');
    expect(edit.textContent).toContain('A$56.10');
    expect(edit.textContent).toContain('+1.5% today');
    expect(edit.textContent).toContain('as of');
    fireEvent.click(edit);
    expect(seen).toMatchObject([{ symbol: 'BHP.AX', targetBuyPrice: 50, targetSignalScore: 70 }]);
  });
});
