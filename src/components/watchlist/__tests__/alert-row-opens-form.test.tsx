// @vitest-environment jsdom
/** "Set an alert" on Home, followed to the watch form: the form opens on that name, and the address never holds it. */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ComponentProps } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { NextForYou } from '@/components/simple/NextForYou';
import { AddWatchRuleForm } from '@/components/watchlist/AddWatchRuleForm';
import { buildLocalPortfolioHoldings, buildLocalWatchlistRows } from '@/lib/local-dashboard';
import type { SignalRow, WatchlistRow } from '@/types/scanner';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock('@/lib/supabase/client', () => ({ isSupabaseConfigured: () => true }));

let sent: Array<{ method: string; body: Record<string, unknown> }> = [];
beforeEach(() => {
  sent = [];
  window.sessionStorage.clear();
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (url === '/api/watchlist') sent.push({ method: init!.method!, body: JSON.parse(String(init!.body)) as Record<string, unknown> });
    return new Response(JSON.stringify({ ok: true }));
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const signals = ['NVDA', 'AMD'].map((symbol) => ({ symbol, close: 100, priceChange1d: 0, lastUpdated: '2026-12-05T05:00:00Z', status: 'no_signal', score: 50, scoreDelta: 0, rsi: 50, companyName: symbol }) as SignalRow);
/** An account whose largest holding is NVDA, with no level on it. */
const home = (watchlist: WatchlistRow[]): ComponentProps<typeof NextForYou> => ({
  place: 'account', mode: 'supabase', reader: 'one', away: [], nowIso: '2026-12-07T06:00:00Z', signals, watchlist,
  holdings: buildLocalPortfolioHoldings([{ symbol: 'NVDA', quantity: 3, averageBuyPrice: 100 }, { symbol: 'AMD', quantity: 2, averageBuyPrice: 100 }] as never, signals),
  watchedSymbols: ['NVDA', 'AMD'], maxPositionPct: 90, events: [], calendarSource: 'live', account: { telegramConnected: true, setupDone: true, failedMessage: 'none' },
});
/** An account's row for NVDA that watches its score alone, with a note. */
const saved = (): WatchlistRow => ({ ...buildLocalWatchlistRows([{ symbol: 'NVDA', targetBuyPrice: 50 }] as never, signals)[0]!, id: 'row-1', targetBuyZone: null, targetSignalScore: 70, notes: 'chips' });

/** Follows the row from Home, then opens the page it leads to. */
function follow(watchlist: WatchlistRow[], click: object = {}) {
  render(<NextForYou {...home(watchlist)} />);
  const link = screen.getByRole('link', { name: 'Set an alert' });
  expect(link.getAttribute('href')).toBe('/watchlist#watch-rule');
  link.addEventListener('click', (event) => event.preventDefault());
  fireEvent.click(link, click);
  cleanup();
  return render(<section id="watch-rule"><AddWatchRuleForm watched={watchlist} /></section>);
}
const box = (name: string) => document.querySelector<HTMLInputElement>(`input[name="${name}"]`)!;

it('opens with the name in it and the price box ready', async () => {
  follow([]);
  await waitFor(() => expect(box('symbol').value).toBe('NVDA'));
  expect(box('targetPrice').value).toBe('');
  expect(document.activeElement).toBe(box('targetPrice'));
  fireEvent.change(box('targetPrice'), { target: { value: '90' } });
  fireEvent.click(screen.getByRole('button', { name: 'Add' }));
  await waitFor(() => expect(sent).toHaveLength(1));
  expect(sent[0]).toMatchObject({ method: 'POST', body: { symbol: 'NVDA', targetPrice: '90' } });
});

it('saves to the row of a name already watched, and keeps its score and note', async () => {
  follow([saved()]);
  await waitFor(() => expect(box('notes').value).toBe('chips'));
  fireEvent.change(box('targetPrice'), { target: { value: '90' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(sent).toHaveLength(1));
  expect(sent[0]).toMatchObject({ method: 'PATCH', body: { id: 'row-1', targetPrice: '90', targetSignalScore: '70', notes: 'chips' } });
});

it('is empty the next time the page is opened, and for a link opened in another tab', async () => {
  const { unmount } = follow([]);
  await waitFor(() => expect(box('symbol').value).toBe('NVDA'));
  unmount();
  render(<section id="watch-rule"><AddWatchRuleForm watched={[]} /></section>);
  expect(box('symbol').value).toBe('');
  cleanup();
  follow([], { metaKey: true });
  expect(box('symbol').value).toBe('');
});
