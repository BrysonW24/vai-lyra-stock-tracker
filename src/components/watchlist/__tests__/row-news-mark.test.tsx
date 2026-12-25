// @vitest-environment jsdom
/** "News 3x usual" on a Watchlist row (mockups/news-against-usual-v3.html): a mark on a busy name, nothing on the rest. */
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { WatchTriggers } from '@/components/watchlist/WatchTriggers';
import type { WatchlistRow } from '@/types/scanner';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock('@/lib/supabase/client', () => ({ isSupabaseConfigured: () => true }));
vi.mock('@/lib/use-solo-quotes', () => ({ useSoloQuotes: () => ({}) }));
vi.mock('@/lib/use-split-history', () => ({ useSplitHistory: () => () => ({ splits: [] }) }));

afterEach(cleanup);

const row = (symbol: string) => ({
  id: `row-${symbol}`, symbol, companyName: `${symbol} Corp`, category: 'Chips', targetBuyZone: 100, currentPrice: 130, distanceToTarget: 30, signalScore: 50, scoreDelta: 0,
  signalStatus: 'watch', triggerState: 'not_ready', targetSignalScore: 60, rsi: 45, macdHistogram: 0, volumeRatio: 1, alertStatus: '', notes: '',
  explanation: { action: 'hold', triggeredBecause: [], missingConfirmation: [], riskNotes: [] },
}) as unknown as WatchlistRow;
const rows = ['FTNT', 'OKTA', 'BHP.AX'].map(row);
/** The phone's list and the laptop's table are both in the page; CSS shows one. */
const marks = (where: 'li' | '[data-watch-table] tr' = 'li') => [...document.querySelectorAll(`${where} [data-row-news]`)].map((mark) => mark.textContent);
const source = () => document.querySelector('[data-watchlist-source]')!.textContent ?? '';
const order = () => [...document.querySelectorAll('a[href^="/tickers/"]')].map((link) => link.getAttribute('href'));

describe('news against usual on the Watchlist', () => {
  it('marks the name well above its usual week, says who counted it and to which day, and names what is not counted', () => {
    render(<WatchTriggers rows={rows} signals={[]} soloMode={false} news={{ marks: { FTNT: { count: 9, usual: 3, from: 'CISA, Thu 24 Dec' } }, notCounted: 'News not counted for BHP.AX' }} />);
    expect(marks()).toEqual(['News 3x usualCISA, Thu 24 Dec']);
    expect(document.querySelector('li [data-row-news]')!.closest('li')!.textContent).toContain('FTNT');
    // The laptop's table carries it too, in the name's own cell (frame 15 of the drawing).
    expect(marks('[data-watch-table] tr')).toEqual(['News 3x usualCISA, Thu 24 Dec']);
    const cell = document.querySelector('[data-watch-table] [data-row-news]')!.closest('td')!;
    expect(cell.querySelector('a')!.getAttribute('href')).toBe('/tickers/FTNT');
    expect(source()).toContain('News not counted for BHP.AX.');
    // A count, never a verdict: the mark carries no green or red.
    expect(document.querySelector('[data-news-tag]')!.innerHTML).not.toMatch(/positive|negative/);
  });

  it('moves no row: the list keeps its order with a mark and without one', () => {
    const { unmount } = render(<WatchTriggers rows={rows} signals={[]} soloMode={false} />);
    const plain = order();
    unmount();
    render(<WatchTriggers rows={rows} signals={[]} soloMode={false} news={{ marks: { OKTA: { count: 9, usual: 3, from: 'CISA, Thu 24 Dec' } }, notCounted: null }} />);
    expect(order()).toEqual(plain);
  });

  it('shows no mark and says nothing about news where nothing is counted, or under the mark\'s own floor', () => {
    const { unmount } = render(<WatchTriggers rows={rows} signals={[]} soloMode={false} />);
    expect([...marks(), ...marks('[data-watch-table] tr')]).toEqual([]);
    expect(source()).not.toContain('News');
    unmount();
    // 2 times the usual, and 4 stories at 4 times: neither is a mark, whatever the caller passed.
    render(<WatchTriggers rows={rows} signals={[]} soloMode={false} news={{ marks: { FTNT: { count: 6, usual: 3, from: 'CISA, Thu 24 Dec' }, OKTA: { count: 4, usual: 1, from: 'CISA, Thu 24 Dec' } }, notCounted: null }} />);
    expect(document.querySelector('[data-news-tag]')).toBeNull();
  });
});
