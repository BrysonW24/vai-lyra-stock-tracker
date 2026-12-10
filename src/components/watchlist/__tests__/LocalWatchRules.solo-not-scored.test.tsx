// @vitest-environment jsdom
/** A Solo name added with no target is a row in "Your watch rules", not in the trigger table: it says so there (row 560). */
import { cleanup, render, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { addLocalWatchItem } from '@/lib/local-watchlist';
import { LocalWatchRules } from '@/components/watchlist/LocalWatchRules';
import { outsideScan, SOLO_NOT_SCORED_NOTE } from '@/lib/solo-not-scored';

vi.mock('@/lib/use-split-history', () => ({ useSplitHistory: () => () => undefined }));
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
});
