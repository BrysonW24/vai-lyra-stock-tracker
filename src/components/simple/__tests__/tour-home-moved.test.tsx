// @vitest-environment jsdom
/**
 * What moved your portfolio on Look around. The data is in the shape Production serves a visitor: mode 'supabase' with
 * an empty portfolio. On Mine the card is the visitor's own holdings, read on this device; on Sample there is no card,
 * so the visitor's own bars are never shown as the sample's.
 */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TourHomeBook, TourHomeMoved, TourHomeSwitch } from '@/components/simple/TourHome';
import { saveLocalHoldings } from '@/lib/local-portfolio';
import type { TourShown } from '@/lib/looking-around';
import type { DashboardData, PortfolioHolding } from '@/types/scanner';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: () => {} }), usePathname: () => '/' }));
vi.mock('@/lib/supabase/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/supabase/client')>()),
  isSupabaseConfigured: () => true,
}));
// A$44 a share after a 10% rise: ten shares are worth A$440, and the day added A$40.
vi.mock('@/lib/request-quote', () => ({
  requestTickerLookup: async () => new Response(JSON.stringify({ valid: true, price: 44, changePercent: 10, currency: 'AUD', sessionDate: '2026-12-23' })),
}));
vi.mock('@/lib/request-holding-actions', () => ({
  holdingsKey: (held: Array<{ symbol: string }>) => held.map((h) => h.symbol).join(','),
  requestHoldingActions: async () => ({ 'BHP.AX': { splits: [], dividends: [], currency: 'AUD' } }),
}));

const CBA = {
  id: null, symbol: 'CBA.AX', quantity: 10, averagePrice: 100, currentPrice: 160, marketValue: 1600, unrealisedPnl: 600,
  unrealisedPnlPercent: 60, portfolioWeight: 100, signalStatus: 'no_signal', riskState: 'neutral', currency: 'AUD', dayChangePct: 2,
} as unknown as PortfolioHolding;
const visitor = { generatedFrom: 'supabase', mode: 'supabase', lookAround: true, portfolio: [], watchlist: [], signals: [], tickers: [], latestRun: {} } as unknown as DashboardData;
const BHP = { symbol: 'BHP.AX', quantity: 10, averageBuyPrice: 40, purchaseDate: '2026-11-03' };

function Home({ start = 'sample' }: { start?: TourShown }) {
  return (
    <>
      <TourHomeSwitch start={start} />
      <TourHomeBook data={visitor} sample={[CBA]} start={start} />
      <div data-cell><TourHomeMoved data={visitor} start={start} /></div>
    </>
  );
}
const cell = () => document.querySelector('[data-cell]')!;
const bars = () => within(within(cell() as HTMLElement).getByRole('list')).getAllByRole('listitem').map((row) => row.textContent);

beforeEach(() => {
  installMemoryStorage();
  document.cookie = 'lyra_demo=1; path=/';
});
afterEach(() => {
  cleanup();
  for (const name of ['lyra_demo', 'lyra_tour_book', 'lyra_tour_names']) document.cookie = `${name}=; path=/; max-age=0`;
});

describe('What moved your portfolio on Look around', () => {
  it('has no card on the sample', async () => {
    render(<Home />);
    await screen.findByRole('group', { name: 'Sample portfolio' });
    expect(cell().innerHTML).toBe('');
  });

  it("draws the visitor's own holdings on Mine, adding up to the first card's change", async () => {
    saveLocalHoldings([BHP]);
    render(<Home />);
    expect((await screen.findByRole('group', { name: 'Your portfolio' })).textContent).toContain('$40');
    expect(within(cell() as HTMLElement).getByRole('heading', { name: 'What moved your portfolio' })).toBeTruthy();
    await vi.waitFor(() => expect(bars()).toEqual(['BHP.AX+A$40']));
  });

  it("takes the visitor's bars away on Sample and brings them back on Mine", async () => {
    saveLocalHoldings([BHP]);
    render(<Home />);
    await vi.waitFor(() => expect(bars()).toEqual(['BHP.AX+A$40']));
    fireEvent.click(screen.getByRole('radio', { name: 'Sample' }));
    expect(cell().innerHTML).toBe('');
    expect(document.body.textContent).not.toContain('BHP.AX');
    fireEvent.click(screen.getByRole('radio', { name: 'Mine' }));
    await vi.waitFor(() => expect(bars()).toEqual(['BHP.AX+A$40']));
  });
});
