// @vitest-environment jsdom
/**
 * The Saved mockup: "Since you saved it" reads score then price, the opened row links to the name and
 * adds it to the Watchlist, and the source line names the close the scores are from (through the shared
 * close-day rule) or says the latest scan when the names do not share one.
 */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/link', () => ({
  default: ({ href, children }: { href: string; children: ReactNode }) => <a href={href}>{children}</a>,
}));
const closeDay = vi.hoisted(() => ({ value: 'Fri 11 Dec' as string | null, shared: true, calls: [] as unknown[] }));
vi.mock('@/lib/price-as-of', () => ({
  sourceTimeWords: () => null,
  sharedCloseDay: (prices: unknown[]) => {
    closeDay.calls.push(prices);
    return prices.length > 1 && !closeDay.shared ? null : closeDay.value;
  },
}));
const save = vi.hoisted(() => vi.fn());
vi.mock('@/lib/account-save', () => ({ accountSave: save }));

import { ResearchQueueView, type CurrentSnapshot } from '@/components/research/ResearchQueueView';
import { HowLyraWorks } from '@/components/HowLyraWorks';
import { loadLocalWatchlist } from '@/lib/local-watchlist';
import { toggleSave } from '@/lib/research-queue';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

beforeEach(() => {
  installMemoryStorage();
  closeDay.calls = [];
  closeDay.shared = true;
  save.mockReset();
  vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ actions: { AAA: { splits: [] } } })));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const now: Record<string, CurrentSnapshot> = {
  AAA: { score: 72, scoreDelta: 1, close: 110, closeAt: '2026-12-11T21:00:00Z', companyName: 'Triple A', status: 'watch' },
};
const keep = (symbol: string, savedAt = new Date().toISOString()) => toggleSave({ symbol, kind: 'ticker', savedScore: 60, savedPrice: 100, savedAt });
const open = (symbol: string) => fireEvent.click(screen.getByRole('button', { name: `${symbol} details` }));
const answer = (body: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(body), { status }));

describe('Saved uplift', () => {
  it('names the close the scores are from, read from the shown names', async () => {
    keep('AAA');
    render(<ResearchQueueView current={now} watchlist={[]} mode="solo" />);
    await waitFor(() => expect(screen.getByText(/Since you saved it:/).textContent).toContain('price +10.0%'));
    expect(screen.getByText(/Saved on this device\. Scores at the last close, Fri 11 Dec, from Yahoo Finance prices\./)).toBeTruthy();
    expect(closeDay.calls.at(-1)).toEqual([{ stamp: '2026-12-11T21:00:00Z', symbol: 'AAA' }]);
  });

  it('says the latest scan when the names share no close', () => {
    closeDay.value = null;
    keep('AAA');
    render(<ResearchQueueView current={now} watchlist={[]} mode="solo" />);
    expect(screen.getByText(/Saved on this device\. Scores from the latest available scan of Yahoo Finance prices\./)).toBeTruthy();
    closeDay.value = 'Fri 11 Dec';
  });

  it('links the opened row to the name, beside the Watchlist and Remove', () => {
    keep('AAA');
    render(<ResearchQueueView current={now} watchlist={[]} mode="solo" />);
    open('AAA');
    expect(screen.getByRole('link', { name: 'Open AAA' }).getAttribute('href')).toBe('/tickers/AAA/more?view=setup');
    expect(screen.getByRole('button', { name: 'Add to Watchlist' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Remove AAA' })).toBeTruthy();
  });

  it('adds the name to the Watchlist in one tap, then links to the list', async () => {
    save.mockImplementation(() => answer({ ok: false, demo: true }));
    keep('AAA');
    render(<ResearchQueueView current={now} watchlist={[]} mode="solo" />);
    open('AAA');
    fireEvent.click(screen.getByRole('button', { name: 'Add to Watchlist' }));
    expect((await screen.findByRole('link', { name: 'On Watchlist' })).getAttribute('href')).toBe('/watchlist');
    expect(loadLocalWatchlist().map((item) => item.symbol)).toEqual(['AAA']);
  });

  it('keeps a keyboard\'s place and says the add aloud, when the button becomes a link', async () => {
    save.mockImplementation(() => answer({ ok: false, demo: true }));
    keep('AAA');
    render(<ResearchQueueView current={now} watchlist={[]} mode="solo" />);
    open('AAA');
    const button = screen.getByRole('button', { name: 'Add to Watchlist' });
    button.focus();
    fireEvent.click(button);
    const link = await screen.findByRole('link', { name: 'On Watchlist' });
    await waitFor(() => expect(document.activeElement).toBe(link));
    expect(screen.getByRole('status').textContent).toBe('AAA is on your watchlist.');
  });

  it('on an account, offers no second add for a name already on the list', () => {
    keep('AAA');
    render(<ResearchQueueView current={now} watchlist={['AAA']} mode="supabase" />);
    open('AAA');
    expect(screen.getByRole('link', { name: 'On Watchlist' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Add to Watchlist' })).toBeNull();
  });

  it('says why when the add is refused, and keeps the button', async () => {
    save.mockImplementation(() => answer({ ok: false, error: 'Sign in to save your watchlist.' }, 401));
    keep('AAA');
    render(<ResearchQueueView current={now} watchlist={[]} mode="supabase" />);
    open('AAA');
    fireEvent.click(screen.getByRole('button', { name: 'Add to Watchlist' }));
    expect((await screen.findByRole('alert')).textContent).toBe('Sign in to save your watchlist.');
    expect(screen.getByRole('button', { name: 'Add to Watchlist' })).toBeTruthy();
  });

  it('labels the current figures Now, with their day only when the names do not share one', () => {
    keep('AAA');
    keep('BBB');
    const two = { ...now, BBB: { ...now.AAA!, companyName: 'Triple B', closeAt: '2026-12-10T05:00:00Z' } };
    const { unmount } = render(<ResearchQueueView current={two} watchlist={[]} mode="solo" />);
    // Each row carries its own figures, opened or not.
    expect(screen.getAllByText('Now')).toHaveLength(2);
    unmount();
    closeDay.shared = false;
    render(<ResearchQueueView current={two} watchlist={[]} mode="solo" />);
    expect(screen.getAllByText('Now, Fri 11 Dec')).toHaveLength(2);
    expect(screen.getByText(/Scores from the latest available scan of Yahoo Finance prices\./)).toBeTruthy();
  });

  it('mentions a share split only when one happened after the save', async () => {
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ actions: { AAA: { splits: [{ date: '2026-12-09', factor: 10 }] } } })));
    keep('AAA', '2026-12-10T16:00:00Z');
    const { unmount } = render(<ResearchQueueView current={now} watchlist={[]} mode="solo" />);
    open('AAA');
    await waitFor(() => expect(screen.getByText(/Since you saved it:/).textContent).toContain('price +10.0%'));
    expect(screen.queryByText(/share split/)).toBeNull();
    unmount();
    toggleSave({ symbol: 'AAA', kind: 'ticker', savedAt: '' });
    keep('AAA', '2026-12-08T16:00:00Z');
    render(<ResearchQueueView current={now} watchlist={[]} mode="solo" />);
    open('AAA');
    expect(await screen.findByText('A share split since then is counted in the change, not in these two prices.')).toBeTruthy();
  });

  it('How it works opens the section that says why a price is not checked', () => {
    keep('AAA');
    render(<ResearchQueueView current={now} watchlist={[]} mode="solo" />);
    const [page, section] = screen.getByRole('link', { name: 'How it works' }).getAttribute('href')!.split('#');
    expect(page).toBe('/account/how-it-works');
    cleanup();
    render(<HowLyraWorks />);
    expect(document.getElementById(section!)?.textContent).toMatch(/price is not checked when Lyra could not read its share splits/);
  });
});
