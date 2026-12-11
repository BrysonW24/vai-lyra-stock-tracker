// @vitest-environment jsdom
/** Row 617: Remove on a holding waits 8 seconds behind an Undo toast, so one tap cannot empty the book. */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PortfolioView, UNDO_MS } from '@/components/portfolio/PortfolioView';
import type { DashboardData } from '@/types/scanner';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
// One object every render, as the real hook gives: a fresh one would re-run the book sync each render.
const QUOTES = {};
vi.mock('@/lib/use-solo-quotes', () => ({ useSoloQuotes: () => QUOTES }));
vi.mock('@/lib/use-split-history', () => ({ useSplitHistory: () => () => ({ splits: [] }) }));

const fetchMock = vi.fn();
beforeEach(() => {
  vi.useFakeTimers();
  fetchMock.mockReset();
  fetchMock.mockImplementation(async (_url: string, init?: { method?: string }) =>
    new Response(JSON.stringify(init?.method === 'DELETE' ? { ok: true } : { ok: true, account: false, owner: null, plans: [] })),
  );
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const row = (symbol: string, id: string) => ({
  id, symbol, quantity: 2, averagePrice: 100, currentPrice: 130, marketValue: 260, unrealisedPnl: 60, unrealisedPnlPercent: 30,
  portfolioWeight: 50, signalScore: 50, scoreDelta: 0, signalStatus: 'watch', actionState: 'hold', rsi: 45, macdState: 'rising',
  riskState: 'neutral', suggestedAction: 'hold', explanation: { riskNotes: [] },
});
const data = { portfolio: [row('NVDA', 'a'), row('AMD', 'b')], signals: [], mode: 'supabase', generatedFrom: 'supabase', latestRun: { timeframe: '1h' } } as unknown as DashboardData;
const deletes = () => fetchMock.mock.calls.filter(([, init]) => (init as { method?: string } | undefined)?.method === 'DELETE');
const deleteBody = (n: number) => JSON.parse((deletes()[n][1] as { body: string }).body);
const removeButtons = (symbol: string) => screen.getAllByLabelText(`Remove ${symbol}`);
const tap = async (el: HTMLElement) => act(async () => void fireEvent.click(el));
const wait = async (ms: number) => act(async () => void vi.advanceTimersByTime(ms));

describe('undo a removed holding (row 617)', () => {
  it('still offers Undo when the removed holding was the only one', async () => {
    const one = { ...data, portfolio: [row('NVDA', 'a')] } as unknown as DashboardData;
    render(<PortfolioView data={one} />);
    await tap(removeButtons('NVDA')[0]);
    expect(screen.getByRole('status').textContent).toContain('Removed NVDA.');
    await tap(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.getAllByLabelText('Remove NVDA').length).toBeGreaterThan(0);
  });

  it('hides the holding at once, deletes nothing yet, and offers a 44px Undo', async () => {
    render(<PortfolioView data={data} />);
    await tap(removeButtons('NVDA')[0]);
    expect(screen.getByRole('status').textContent).toContain('Removed NVDA.');
    expect(screen.queryAllByLabelText('Remove NVDA').length).toBe(0);
    expect(screen.getAllByLabelText('Remove AMD').length).toBeGreaterThan(0);
    expect(deletes().length).toBe(0);
    const undo = screen.getByRole('button', { name: 'Undo' });
    expect(undo.className).toContain('min-h-11');
    expect(undo.className).toContain('min-w-11');
  });

  it('Undo brings the holding back and it is never deleted', async () => {
    render(<PortfolioView data={data} />);
    await tap(removeButtons('NVDA')[0]);
    await tap(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.getAllByLabelText('Remove NVDA').length).toBeGreaterThan(0);
    expect(screen.queryByRole('status')).toBeNull();
    await wait(UNDO_MS + 1000);
    expect(deletes().length).toBe(0);
  });

  it('deletes the holding by id after the wait, and the toast goes', async () => {
    render(<PortfolioView data={data} />);
    await tap(removeButtons('NVDA')[0]);
    await wait(UNDO_MS - 100);
    expect(deletes().length).toBe(0);
    await wait(200);
    expect(deletes().length).toBe(1);
    expect(deleteBody(0)).toEqual({ id: 'a' });
    expect(screen.queryByRole('status')).toBeNull();
    expect(screen.queryAllByLabelText('Remove NVDA').length).toBe(0);
  });

  it('a second Remove settles the first at once and the toast moves to the second', async () => {
    render(<PortfolioView data={data} />);
    await tap(removeButtons('NVDA')[0]);
    await tap(removeButtons('AMD')[0]);
    expect(deletes().length).toBe(1);
    expect(deleteBody(0)).toEqual({ id: 'a' });
    expect(screen.getByRole('status').textContent).toContain('Removed AMD.');
  });

  it('leaving the page settles a waiting removal instead of losing it', async () => {
    const { unmount } = render(<PortfolioView data={data} />);
    await tap(removeButtons('NVDA')[0]);
    unmount();
    expect(deletes().length).toBe(1);
  });
});
