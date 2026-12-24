// @vitest-environment jsdom
/**
 * Look around on Portfolio, as look-around-v3.html draws it (frames 2 to 4). A visitor with no account sees
 * a sample book that says it is a sample, and one switch to their own holdings, which are kept on this
 * device. The sample offers one main button to load a file; their own holdings offer one row to create an
 * account. An account and Solo see none of it.
 */
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PortfolioView } from '@/components/portfolio/PortfolioView';
import { chooseTourBook, loadTourBook, removeLocalHolding, saveLocalHoldings, TOUR_BOOK_EVENT } from '@/lib/local-portfolio';
import type { DashboardData, PortfolioHolding } from '@/types/scanner';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: () => {} }) }));
vi.mock('@/lib/supabase/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/supabase/client')>()),
  isSupabaseConfigured: () => true,
}));
vi.mock('@/lib/use-split-history', () => ({ useSplitHistory: () => () => ({ splits: [] }) }));
vi.mock('@/components/portfolio/AddHoldingForm', () => ({ AddHoldingForm: () => null }));
vi.mock('@/components/portfolio/PortfolioFrame', () => ({ PortfolioFrame: () => null }));
// The import says which holdings it was handed to check a file against.
vi.mock('@/components/portfolio/ImportHoldings', () => ({
  ImportHoldings: ({ held }: { held: { symbol: string }[] }) => <p data-testid="import">checked against: {held.map((h) => h.symbol).join(', ') || 'nothing'}</p>,
}));
vi.mock('@/lib/request-quote', () => ({
  NOT_COVERED: 'Lyra no longer covers this name.',
  requestTickerLookup: async (symbol: string) => new Response(JSON.stringify({ valid: true, price: symbol === 'BHP.AX' ? 44 : 150, currency: 'AUD' })),
}));
vi.mock('@/lib/request-holding-actions', () => ({
  holdingsKey: (held: Array<{ symbol: string }>) => held.map((h) => h.symbol).join(','),
  requestHoldingActions: async () => ({}),
}));

const sample = {
  symbol: 'NVDA', quantity: 8, averagePrice: 100, currentPrice: 120, marketValue: 960, unrealisedPnl: 160,
  unrealisedPnlPercent: 20, portfolioWeight: 100, signalScore: 50, scoreDelta: 0, signalStatus: 'no_signal',
  actionState: 'hold', suggestedAction: 'Hold', rsi: 50, macdState: 'flat', riskState: 'neutral', currency: 'USD',
  explanation: { action: 'hold', triggeredBecause: [], missingConfirmation: [], riskNotes: [] },
} as unknown as PortfolioHolding;
const visit = { generatedFrom: 'demo', mode: 'demo', portfolio: [sample], signals: [], latestRun: { timeframe: '1h' } } as unknown as DashboardData;
const account = { ...visit, generatedFrom: 'supabase', mode: 'supabase' } as unknown as DashboardData;
const solo = { ...visit, mode: 'solo' } as unknown as DashboardData;
const BHP = { symbol: 'BHP.AX', quantity: 10, averageBuyPrice: 40, purchaseDate: '2026-11-03' };
const CBA = { symbol: 'CBA.AX', quantity: 5, averageBuyPrice: 120, purchaseDate: '2026-11-04' };

const chosen = () => screen.getAllByRole('radio').find((radio) => radio.getAttribute('aria-checked') === 'true')?.textContent;
const gradients = () => [...document.querySelectorAll('a, button')].filter((el) => el.className.includes('lyra-brand-gradient')).map((el) => el.textContent);
/** The amber tag beside the title, which is not the switch's own word. */
const sampleTag = () => screen.queryAllByText('Sample').filter((el) => el.getAttribute('role') !== 'radio');

beforeEach(() => {
  installMemoryStorage();
  vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ ok: true, account: false, owner: null, plans: [] })));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('Look around on Portfolio', () => {
  it('opens on the sample, says so, and its one main button loads your own file', async () => {
    render(<PortfolioView data={visit} tour />);
    await screen.findAllByText('NVDA');
    expect(chosen()).toBe('Sample');
    expect(sampleTag()).toHaveLength(1);
    expect(gradients()).toEqual(['Load your CommSec file']);
    expect(screen.queryByRole('link', { name: /Create an account/ })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Load your CommSec file' }));
    // A file is checked against what the visitor keeps here, never against the sample.
    expect(screen.getByTestId('import').textContent).toBe('checked against: nothing');
  });

  it('Mine with nothing kept says so, draws no sample holding and gives the two ways in', async () => {
    render(<PortfolioView data={visit} tour />);
    await screen.findAllByText('NVDA');
    fireEvent.click(screen.getByRole('radio', { name: 'Mine' }));

    expect(await screen.findByText('Nothing of yours here yet')).toBeTruthy();
    expect(chosen()).toBe('Mine');
    expect(screen.queryByText('NVDA')).toBeNull();
    expect(sampleTag()).toHaveLength(0);
    expect(gradients()).toEqual(['Load your CommSec file']);
    expect(screen.getByRole('button', { name: 'Add holding' })).toBeTruthy();
    expect(screen.getByText('Kept on this device.').parentElement?.textContent).toBe('Kept on this device. No account needed.');
    const steps = within(screen.getByRole('region', { name: 'How to load your file' })).getAllByRole('listitem').map((step) => step.textContent);
    expect(steps).toEqual(['1Export from CommSecTrade, Manage Orders, Confirmations', '2Load the file hereLyra reads it on this device', '3See your returnAgainst the index, dividends counted']);
    expect(screen.getByText('Stake and Interactive Brokers files load too.')).toBeTruthy();
    // Nothing is held, so there is nothing for an account to bring along.
    expect(screen.queryByRole('link', { name: /Create an account/ })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Load your CommSec file' }));
    expect(screen.getByTestId('import')).toBeTruthy();
  });

  it('with holdings kept here it opens on Mine, priced, with one row to create an account', async () => {
    saveLocalHoldings([BHP, CBA]);
    render(<PortfolioView data={visit} tour />);
    const total = screen.getByRole('region', { name: 'Portfolio total' });
    // 10 at 44 and 5 at 150.
    await waitFor(() => expect(total.textContent).toContain('A$1,190'));
    expect(chosen()).toBe('Mine');
    expect(screen.queryByText('NVDA')).toBeNull();
    expect(sampleTag()).toHaveLength(0);

    const row = screen.getByRole('link', { name: /Create an account/ });
    expect(row.getAttribute('href')).toBe('/auth/signup');
    expect(row.textContent).toBe('Create an accountYour 2 holdings come along');
    expect(document.body.textContent).toContain('Kept on this device, not in an account.');
    // The page keeps its one main button, and the row is not a second one.
    expect(gradients()).toEqual(['Add holding']);
  });

  it('counts one holding as one', async () => {
    saveLocalHoldings([BHP]);
    render(<PortfolioView data={visit} tour />);
    expect((await screen.findByRole('link', { name: /Create an account/ })).textContent).toBe('Create an accountYour holding comes along');
  });

  it('goes back to the sample in one tap, and a holding kept after that shows Mine again', async () => {
    saveLocalHoldings([BHP]);
    render(<PortfolioView data={visit} tour />);
    await screen.findByRole('link', { name: /Create an account/ });

    fireEvent.click(screen.getByRole('radio', { name: 'Sample' }));
    await screen.findAllByText('NVDA');
    expect(sampleTag()).toHaveLength(1);
    expect(screen.queryByRole('link', { name: /Create an account/ })).toBeNull();
    expect(document.body.textContent).not.toContain('Kept on this device, not in an account.');
    fireEvent.click(screen.getByRole('button', { name: 'Load your CommSec file' }));
    expect(screen.getByTestId('import').textContent).toBe('checked against: BHP.AX');

    await act(async () => {
      saveLocalHoldings([BHP, CBA]);
    });
    // The add page has no switch of its own: back on Portfolio, it says Mine.
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    await waitFor(() => expect(chosen()).toBe('Mine'));
  });

  it('is not drawn for an account, on Solo, or where the read of an account failed', async () => {
    saveLocalHoldings([BHP]);
    // Signed in after a look around: the cookie may still be there, and the holdings are the account's.
    const signedIn = render(<PortfolioView data={account} tour />);
    await screen.findAllByText('NVDA');
    expect(screen.queryByRole('radiogroup', { name: 'Holdings shown' })).toBeNull();
    expect(sampleTag()).toHaveLength(0);
    expect(screen.queryByRole('link', { name: /Create an account/ })).toBeNull();
    signedIn.unmount();

    const device = render(<PortfolioView data={solo} tour />);
    await screen.findAllByText('BHP.AX');
    expect(screen.queryByRole('radiogroup', { name: 'Holdings shown' })).toBeNull();
    expect(screen.queryByRole('link', { name: /Create an account/ })).toBeNull();
    device.unmount();

    // Sample figures with no look around behind them: the holdings kept here show, as before, with no switch.
    render(<PortfolioView data={visit} />);
    await screen.findAllByText('BHP.AX');
    expect(screen.queryByRole('radiogroup', { name: 'Holdings shown' })).toBeNull();
    expect(screen.queryByText('NVDA')).toBeNull();
  });
});

describe('which holdings a visitor looking around is shown', () => {
  it('is the sample until a holding is kept here, then their own', () => {
    expect(loadTourBook()).toBe('sample');
    saveLocalHoldings([BHP]);
    expect(loadTourBook()).toBe('mine');
  });

  it('remembers a tap, and tells the page at once', () => {
    saveLocalHoldings([BHP]);
    const heard: string[] = [];
    const listen = (event: Event) => heard.push((event as CustomEvent<string>).detail);
    window.addEventListener(TOUR_BOOK_EVENT, listen);
    chooseTourBook('sample');
    window.removeEventListener(TOUR_BOOK_EVENT, listen);
    expect(heard).toEqual(['sample']);
    expect(loadTourBook()).toBe('sample');
  });

  it('shows Mine again when another holding is kept, and leaves the choice alone when one is removed', () => {
    saveLocalHoldings([BHP, CBA]);
    chooseTourBook('sample');
    removeLocalHolding('CBA.AX');
    expect(loadTourBook()).toBe('sample');
    saveLocalHoldings([BHP, CBA]);
    expect(loadTourBook()).toBe('mine');
  });

  it('still tells the page when this browser keeps nothing', () => {
    Object.defineProperty(window, 'localStorage', { configurable: true, value: { getItem: () => null, setItem: () => { throw new Error('private'); }, removeItem: () => {} } });
    const heard: string[] = [];
    const listen = (event: Event) => heard.push((event as CustomEvent<string>).detail);
    window.addEventListener(TOUR_BOOK_EVENT, listen);
    chooseTourBook('mine');
    window.removeEventListener(TOUR_BOOK_EVENT, listen);
    expect(heard).toEqual(['mine']);
  });
});
