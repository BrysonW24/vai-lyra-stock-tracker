// @vitest-environment jsdom
/** A Solo name added with no target is a row on the one list, and says it is priced, not scored (row 560). The long note sits behind "How it works". */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { addLocalWatchItem } from '@/lib/local-watchlist';
import { WatchTriggers } from '@/components/watchlist/WatchTriggers';
import { HowLyraWorks } from '@/components/HowLyraWorks';
import { outsideScan, scoredNames, SOLO_NOT_SCORED_NOTE } from '@/lib/solo-not-scored';
import { demoDashboardData } from '@/lib/demo-data';

// A closed session goes by its weekday for a week and by its date after that, so these days are read soon after.
beforeEach(() => void vi.useFakeTimers({ now: new Date('2026-12-14T02:00:00Z'), toFake: ['Date'] }));
afterEach(() => void vi.useRealTimers());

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

describe('Solo names on the one list', () => {
  it('knows which names are outside the scan from one helper, asked of the page\'s own scan', () => {
    expect(outsideScan('cost', ['NVDA'])).toBe(true);
    expect(outsideScan(' nvda ', ['NVDA'])).toBe(false);
    // A name the scan carries only as a sample, or with no price, is not one it scores.
    expect(scoredNames([{ symbol: 'nvda', close: 141.22 }, { symbol: 'AMD', close: 512.84, sample: true }, { symbol: 'CRM', close: Number.NaN }])).toEqual(['NVDA']);
  });

  it('says a name added with no target price is priced but not scored', async () => {
    device();
    addLocalWatchItem({ symbol: 'COST' });
    const { container } = render(<WatchTriggers rows={[]} signals={[]} soloMode simple />);
    await waitFor(() => expect(container.textContent).toContain('COST'));
    expect(container.querySelector('[data-watch-list] > li')!.textContent).toContain('priced, not scored');
    const source = render(<HowLyraWorks />).container.querySelector('#watchlist-portfolio');
    expect(source?.textContent).toContain(SOLO_NOT_SCORED_NOTE);
  });

  it('says nothing when every name is in the scan', async () => {
    device();
    addLocalWatchItem({ symbol: 'NVDA' });
    const { container } = render(<WatchTriggers rows={[]} signals={demoDashboardData.signals.filter((signal) => signal.symbol === 'NVDA')} soloMode simple />);
    await waitFor(() => expect(container.textContent).toContain('NVDA'));
    expect(container.textContent).not.toContain('not scored');
  });

  it('shows priced row context and opens the saved level for editing', async () => {
    device();
    addLocalWatchItem({ symbol: 'BHP.AX', targetBuyPrice: 50, targetSignalScore: 70 });
    const seen: unknown[] = [];
    window.addEventListener('lyra:watchlist-edit', (event) => seen.push((event as CustomEvent).detail), { once: true });
    const { container } = render(<WatchTriggers rows={[]} signals={[{ symbol: 'BHP.AX', companyName: 'BHP Group' } as never]} soloMode simple />);
    const toggle = await screen.findByRole('button', { name: 'BHP.AX details' });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    const edit = await screen.findByRole('button', { name: 'Edit watch rule for BHP.AX' });
    const row = container.querySelector('[data-watch-list] > li')!;
    expect(row.textContent).toContain('BHP Group');
    expect(row.textContent).toContain('A$56.10');
    expect(row.textContent).toContain('+1.5% on Friday');
    expect(row.textContent).toContain('as of');
    expect(row.querySelector('a')!.getAttribute('href')).toBe('/tickers/BHP.AX');
    fireEvent.click(edit);
    expect(seen).toMatchObject([{ symbol: 'BHP.AX', targetBuyPrice: 50, targetSignalScore: 70 }]);
  });
});
