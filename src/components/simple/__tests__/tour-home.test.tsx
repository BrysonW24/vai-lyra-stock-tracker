// @vitest-environment jsdom
/**
 * Home on Look around (look-around-v3.html, frames 1 and 4b): the sample portfolio, which says it is one, or what the
 * visitor keeps on this device, by the one switch Portfolio has too. The data is in the shape Production serves a
 * visitor: mode 'supabase', an empty portfolio and watchlist, and the samples handed over apart.
 */
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HomeDate } from '@/components/HomeDate';
import { GettingStartedBanner } from '@/components/GettingStartedBanner';
import { TourHomeBook, TourHomeDate, TourHomeSwitch, TourHomeWatching } from '@/components/simple/TourHome';
import { loadLocalHoldings, saveLocalHoldings } from '@/lib/local-portfolio';
import { addLocalWatchItem, loadLocalWatchlist, saveLocalWatchlist } from '@/lib/local-watchlist';
import type { TourShown } from '@/lib/looking-around';
import type { DashboardData, PortfolioHolding, WatchlistRow } from '@/types/scanner';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: () => {} }), usePathname: () => '/' }));
vi.mock('@/lib/supabase/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/supabase/client')>()),
  isSupabaseConfigured: () => true,
}));
vi.mock('@/lib/request-quote', () => ({
  requestTickerLookup: async () => new Response(JSON.stringify({ valid: true, price: 44, currency: 'AUD' })),
}));
vi.mock('@/lib/request-holding-actions', () => ({
  holdingsKey: (held: Array<{ symbol: string }>) => held.map((h) => h.symbol).join(','),
  requestHoldingActions: async () => ({ 'BHP.AX': { splits: [], dividends: [], currency: 'AUD' } }),
}));

const CBA = {
  id: null, symbol: 'CBA.AX', quantity: 10, averagePrice: 100, currentPrice: 160, marketValue: 1600, unrealisedPnl: 600,
  unrealisedPnlPercent: 60, portfolioWeight: 100, signalStatus: 'no_signal', riskState: 'neutral', currency: 'AUD',
} as unknown as PortfolioHolding;
const MSFT = { symbol: 'MSFT', companyName: 'Microsoft Corporation' } as unknown as WatchlistRow;
const visitor = { generatedFrom: 'supabase', mode: 'supabase', lookAround: true, portfolio: [], watchlist: [], signals: [], tickers: [], latestRun: {} } as unknown as DashboardData;
const BHP = { symbol: 'BHP.AX', quantity: 10, averageBuyPrice: 40, purchaseDate: '2026-11-03' };

function Home({ start = 'sample', names = 'sample' }: { start?: TourShown; names?: TourShown }) {
  return (
    <>
      <TourHomeDate start={start} />
      <TourHomeSwitch start={start} />
      <TourHomeBook data={visitor} sample={[CBA]} start={start} />
      <GettingStartedBanner tour={start} />
      <TourHomeWatching data={visitor} sample={[MSFT]} start={names} />
    </>
  );
}
/** The amber tag, which is not the switch's own word. */
const tag = () => screen.queryAllByText('Sample').filter((el) => el.getAttribute('role') !== 'radio');

beforeEach(() => {
  installMemoryStorage();
  document.cookie = 'lyra_demo=1; path=/';
});
afterEach(() => {
  cleanup();
  for (const name of ['lyra_demo', 'lyra_tour_book', 'lyra_tour_names']) document.cookie = `${name}=; path=/; max-age=0`;
});

describe('Home on Look around', () => {
  it('tells the server at once when a holding or a name is kept here, so the next page is drawn as Mine from the start', () => {
    expect(document.cookie).not.toMatch(/lyra_tour/);
    saveLocalHoldings([BHP]);
    expect(document.cookie).toContain('lyra_tour_book=mine');
    addLocalWatchItem({ symbol: 'AMD' });
    expect(document.cookie).toContain('lyra_tour_names=mine');
  });

  it('still keeps a holding and a name where a cookie cannot be written: the cookie is no part of the save', () => {
    const cookie = vi.spyOn(Document.prototype, 'cookie', 'set').mockImplementation(() => {
      throw new Error('cookies are blocked');
    });
    try {
      expect(saveLocalHoldings([BHP])).toBe(true);
      expect(loadLocalHoldings().map((holding) => holding.symbol)).toEqual(['BHP.AX']);
      expect(saveLocalWatchlist([{ symbol: 'AMD' }])).toBe(true);
      expect(loadLocalWatchlist().map((item) => item.symbol)).toEqual(['AMD']);
      expect(cookie).toHaveBeenCalled();
    } finally {
      cookie.mockRestore();
    }
  });

  it('opens on the sample, and the page and each card say it is one', async () => {
    render(<Home />);
    expect(tag()).toHaveLength(1);
    expect(screen.getByRole('heading', { name: 'Sample portfolio' })).toBeTruthy();
    expect(within(screen.getByRole('group', { name: 'Sample portfolio' })).getByText(/^A sample portfolio/)).toBeTruthy();
    expect(screen.getByText('In 1 sample holding')).toBeTruthy();
    expect(screen.getByText('Sample watchlist')).toBeTruthy();
    expect(screen.getByRole('group', { name: 'Sample portfolio' }).textContent).toContain('$1,600');
    expect(screen.queryByText(/Your (book|portfolio)/)).toBeNull();
    // Nobody holds the sample, so it is given no line of its own against the index.
    expect(screen.queryByRole('radiogroup', { name: 'Period' })).toBeNull();
    expect(screen.queryByText('Names you watch')).toBeNull();
    expect(await screen.findByText('See your own holdings on every device')).toBeTruthy();
  });

  it('keeps a place for the date at the top before the date is read, with the Sample tag after it', () => {
    // As first sent: the date is not known yet, and its place is already there.
    const first = document.createElement('div');
    first.innerHTML = renderToString(<HomeDate sample />);
    expect(first.querySelector('[data-home-date]')?.textContent).toBe('');
    expect(first.querySelector('[data-home-date]')?.nextElementSibling?.textContent).toBe('Sample');
    // Once read, the date is in that same place.
    const { container } = render(<HomeDate sample />);
    const date = container.querySelector('[data-home-date]');
    expect(date?.textContent).toMatch(/^[A-Z][a-z]{2} \d{1,2} [A-Z][a-z]{2,4}$/);
    expect(date?.nextElementSibling?.textContent).toBe('Sample');
  });

  it('Mine with holdings and no name watched yet: the names are the sample\'s, and their card says so', async () => {
    saveLocalHoldings([BHP]);
    render(<Home />);
    // Their own portfolio, so the page's Sample tag is gone.
    expect((await screen.findByRole('group', { name: 'Your portfolio' })).textContent).toContain('$440');
    expect(tag()).toHaveLength(0);
    // The names are still the sample's. The card's title is then the one place that says so, and it does.
    expect(screen.getByText('Sample watchlist')).toBeTruthy();
    expect(screen.getByText('MSFT')).toBeTruthy();
    expect(screen.queryByText('Names you watch')).toBeNull();
    // Once they watch a name, the card is theirs and the sample's name is gone.
    act(() => { addLocalWatchItem({ symbol: 'AMD' }); });
    expect(await screen.findByText('Names you watch')).toBeTruthy();
    expect(screen.queryByText('Sample watchlist')).toBeNull();
    expect(screen.queryByText('MSFT')).toBeNull();
  });

  it('Mine shows what is kept on this device, priced, with no sample figure or tag left on the page', async () => {
    saveLocalHoldings([BHP]);
    addLocalWatchItem({ symbol: 'AMD' });
    render(<Home />);
    expect((await screen.findByRole('group', { name: 'Your portfolio' })).textContent).toContain('$440');
    expect(screen.getByText('Names you watch')).toBeTruthy();
    expect(screen.getByText('AMD')).toBeTruthy();
    expect(screen.queryByText('MSFT')).toBeNull();
    expect(screen.queryByText(/Sample portfolio|Sample watchlist|sample holding/)).toBeNull();
    expect(tag()).toHaveLength(0);
    expect(await screen.findByText('Your holding comes along')).toBeTruthy();
  });

  it('one tap goes to the sample and back, and nothing kept is changed', async () => {
    saveLocalHoldings([BHP]);
    render(<Home />);
    await screen.findByRole('group', { name: 'Your portfolio' });
    fireEvent.click(screen.getByRole('radio', { name: 'Sample' }));
    expect(screen.getByRole('group', { name: 'Sample portfolio' }).textContent).toContain('$1,600');
    expect(tag()).toHaveLength(1);
    fireEvent.click(screen.getByRole('radio', { name: 'Mine' }));
    expect((await screen.findByRole('group', { name: 'Your portfolio' })).textContent).toContain('$440');
  });

  it('Mine with nothing kept says so, and draws no sample figure', async () => {
    render(<Home />);
    fireEvent.click(screen.getByRole('radio', { name: 'Mine' }));
    expect(await screen.findByText('Nothing added yet')).toBeTruthy();
    expect(screen.queryByText(/sample portfolio/i)).toBeNull();
    expect(screen.getByText('See your own holdings on every device')).toBeTruthy();
  });

  it('the next page is sent as this browser last showed it, so a sample is never drawn and then taken away', async () => {
    saveLocalHoldings([BHP]);
    render(<Home />);
    await screen.findByRole('group', { name: 'Your portfolio' });
    expect(document.cookie).toContain('lyra_tour_book=mine');
    // The cookie says which of the two, and never what is held.
    expect(document.cookie).not.toContain('BHP');
    const sent = renderToString(<Home start="mine" names="mine" />);
    expect(sent).not.toContain('Sample portfolio');
    expect(sent).not.toContain('Sample watchlist');
    expect(sent).toContain('Loading your portfolio');
  });

  it('the account line already says holdings come along on the page that is sent, so it keeps its length once this browser is read', async () => {
    saveLocalHoldings([BHP]);
    const sent = renderToString(<GettingStartedBanner visitor tour="mine" />);
    expect(sent).toContain('Your holdings come along');
    expect(sent).not.toContain('See your own holdings on every device');

    render(<GettingStartedBanner tour="mine" />);
    expect(await screen.findByText('Your holding comes along')).toBeTruthy();
  });

  it('with nothing kept after all, the account line goes back to what an account is for', async () => {
    render(<GettingStartedBanner tour="mine" />);
    expect(await screen.findByText('See your own holdings on every device')).toBeTruthy();
  });
});
