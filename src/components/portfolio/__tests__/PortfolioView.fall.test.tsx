// @vitest-environment jsdom
/** One name's fall opens over the Portfolio list at the same address, and Back returns to the tile it was opened from. */
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { PortfolioView } from '@/components/portfolio/PortfolioView';
import { requestHoldingCloses } from '@/lib/request-holding-closes';
import type { DashboardData } from '@/types/scanner';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock('@/lib/use-solo-quotes', () => ({ useSoloQuotes: () => ({}) }));
vi.mock('@/lib/use-split-history', () => ({ useSplitHistory: () => () => ({ splits: [] }) }));
vi.mock('@/lib/request-portfolio-frame', () => ({ requestPortfolioFrame: vi.fn(async () => null) }));
vi.mock('@/lib/request-holding-closes', () => ({ requestHoldingCloses: vi.fn() }));

const LAST = Date.parse(new Date().toISOString().slice(0, 10));
const DATES = Array.from({ length: 60 }, (_, at) => new Date(LAST - (59 - at) * 86_400_000).toISOString().slice(0, 10));
const line = { dates: DATES, closes: DATES.map((_, at) => (at < 40 ? 100 : 90)), lastDayFinished: true };
const holding = (symbol: string) => ({
  symbol, quantity: 2, averagePrice: 100, currentPrice: 90, marketValue: 180, unrealisedPnl: -20, unrealisedPnlPercent: -10, currency: 'USD', purchaseDate: DATES[0],
  portfolioWeight: 50, signalScore: 50, scoreDelta: 0, signalStatus: 'watch', actionState: 'hold', rsi: 45, macdState: 'rising',
  riskState: 'neutral', suggestedAction: 'hold', explanation: { riskNotes: [] },
});

beforeEach(() => {
  vi.mocked(requestHoldingCloses).mockResolvedValue({ NWR: line, OAK: line });
  vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ ok: true, account: false, owner: null, plans: [], limitPct: null })));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('opens a name from its tile over the list, and Back returns to that tile', async () => {
  const data = { portfolio: [holding('NWR'), holding('OAK')], signals: [], mode: 'supabase', generatedFrom: 'supabase', latestRun: { timeframe: '1h' } } as unknown as DashboardData;
  const { container } = render(<PortfolioView data={data} />);
  const tiles = await screen.findByRole('list', { name: 'Your names' });
  const tile = within(tiles).getAllByRole('button').find((button) => button.textContent!.includes('OAK'))!;
  const list = container.querySelector('[data-view="list"]')!;
  const address = window.location.href;
  expect(list.closest('[hidden]')).toBeNull();

  fireEvent.click(tile);
  const back = await screen.findByRole('button', { name: 'Back to Portfolio' });
  expect(screen.getByRole('heading', { level: 1, name: 'OAK' })).toBe(document.activeElement);
  // Put away and not thrown away: what was open or typed in the list is still there.
  expect(list.isConnected).toBe(true);
  expect(list.closest('[hidden]')).not.toBeNull();
  expect(window.location.href).toBe(address);

  fireEvent.click(back);
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Back to Portfolio' })).toBeNull());
  expect(list.closest('[hidden]')).toBeNull();
  expect(document.activeElement).toBe(tile);
  expect(window.location.href).toBe(address);
});
