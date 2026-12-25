// @vitest-environment jsdom
/**
 * Look around on Portfolio, as look-around-v3.html draws it (frames 2 to 4). A visitor with no account sees
 * a sample portfolio that says it is a sample, and one switch to their own holdings, which are kept on this
 * device. The sample offers one main button to load a file; their own holdings offer one row to create an
 * account. An account and Solo see none of it.
 *
 * Every page here is in the shape Production serves a visitor: mode 'supabase', an empty portfolio, the
 * Look around mark, and the sample handed over apart from `data.portfolio`.
 */
import { renderToString } from 'react-dom/server';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PortfolioView, UNDO_MS } from '@/components/portfolio/PortfolioView';
import { addLocalHolding, loadLocalHoldings, removeLocalHolding, saveLocalHoldings } from '@/lib/local-portfolio';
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
  requestTickerLookup: async (symbol: string) => new Response(JSON.stringify({ valid: true, price: symbol === 'BHP.AX' ? 44 : 150, currency: symbol === 'NVDA' ? 'USD' : 'AUD' })),
}));
vi.mock('@/lib/request-holding-actions', () => ({
  holdingsKey: (held: Array<{ symbol: string }>) => held.map((h) => h.symbol).join(','),
  requestHoldingActions: async () => ({}),
}));

/** One row of the sample, as getSampleBook gives it: priced, and with no stored row behind it. */
const NVDA = {
  id: null, symbol: 'NVDA', quantity: 8, averagePrice: 100, currentPrice: 120, marketValue: 960, unrealisedPnl: 160,
  unrealisedPnlPercent: 20, portfolioWeight: 100, signalScore: 50, scoreDelta: 0, signalStatus: 'no_signal',
  actionState: 'hold', suggestedAction: 'Hold', rsi: 50, macdState: 'flat', riskState: 'neutral', currency: 'USD',
  explanation: { action: 'hold', triggeredBecause: [], missingConfirmation: [], riskNotes: [] },
} as unknown as PortfolioHolding;
const SAMPLE = [NVDA];
/** What Production serves a visitor on Look around. */
const visitor = { generatedFrom: 'supabase', mode: 'supabase', lookAround: true, portfolio: [], signals: [], latestRun: { timeframe: '1h' } } as unknown as DashboardData;
/** An account that holds NVDA: no mark, and no sample is handed over. */
const account = { generatedFrom: 'supabase', mode: 'supabase', portfolio: [{ ...NVDA, id: 'row-1' }], signals: [], latestRun: { timeframe: '1h' } } as unknown as DashboardData;
const solo = { generatedFrom: 'demo', mode: 'solo', portfolio: [], signals: [], latestRun: { timeframe: '1h' } } as unknown as DashboardData;
const BHP = { symbol: 'BHP.AX', quantity: 10, averageBuyPrice: 40, purchaseDate: '2026-11-03' };
const CBA = { symbol: 'CBA.AX', quantity: 5, averageBuyPrice: 120, purchaseDate: '2026-11-04' };

const chosen = () => screen.getAllByRole('radio').find((radio) => radio.getAttribute('aria-checked') === 'true')?.textContent;
const gradients = () => [...document.querySelectorAll('a, button')].filter((el) => el.className.includes('lyra-brand-gradient')).map((el) => el.textContent);
/** The amber tag beside the title, which is not the switch's own word. */
const sampleTag = () => screen.queryAllByText('Sample').filter((el) => el.getAttribute('role') !== 'radio');
/** Rows on screen that name a share. The plans card stays in the page with the `hidden` attribute, so it is left out. */
const rowsNaming = (symbol: string) => screen.queryAllByText(symbol).filter((el) => !el.closest('[hidden]'));
const noSwitch = () => expect(screen.queryByRole('radiogroup', { name: 'Holdings shown' })).toBeNull();

beforeEach(() => {
  installMemoryStorage();
  vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ ok: true, account: false, owner: null, plans: [] })));
});
afterEach(() => {
  vi.useRealTimers();
  cleanup();
  vi.unstubAllGlobals();
});

describe('Look around on Portfolio', () => {
  it('opens on the sample, says so, and its one main button loads your own file', async () => {
    render(<PortfolioView data={visitor} sample={SAMPLE} />);
    await screen.findAllByText('NVDA');
    expect(chosen()).toBe('Sample');
    expect(sampleTag()).toHaveLength(1);
    expect(gradients()).toEqual(['Load your CommSec file']);
    expect(screen.queryByRole('link', { name: /Create an account/ })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Load your CommSec file' }));
    // A file is checked against what the visitor keeps here, never against the sample.
    expect(screen.getByTestId('import').textContent).toBe('checked against: nothing');
  });

  it('gives a sample holding nothing to remove, edit or plan, so a share the visitor really keeps is left alone', async () => {
    // The visitor keeps NVDA too, and has gone back to look at the sample.
    saveLocalHoldings([{ symbol: 'NVDA', quantity: 3, averageBuyPrice: 90, purchaseDate: '2026-11-03' }]);
    render(<PortfolioView data={visitor} sample={SAMPLE} />);
    await waitFor(() => expect(chosen()).toBe('Mine'));
    // Its rows are drawn once its price is read.
    await waitFor(() => expect(screen.getAllByLabelText('Remove NVDA').length).toBeGreaterThan(0));

    fireEvent.click(screen.getByRole('radio', { name: 'Sample' }));
    await waitFor(() => expect(sampleTag()).toHaveLength(1));
    expect(screen.queryAllByLabelText('Remove NVDA')).toHaveLength(0);
    expect(screen.queryByRole('link', { name: /^Edit/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /plan for NVDA/i })).toBeNull();
    expect(loadLocalHoldings().map((held) => [held.symbol, held.quantity])).toEqual([['NVDA', 3]]);
  });

  it('Mine with nothing kept says so, draws no sample holding and gives the two ways in', async () => {
    render(<PortfolioView data={visitor} sample={SAMPLE} />);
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
    render(<PortfolioView data={visitor} sample={SAMPLE} />);
    // The total is drawn once the prices are read (frame 5 draws none before that).
    const total = await screen.findByRole('region', { name: 'Portfolio total' });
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
    render(<PortfolioView data={visitor} sample={SAMPLE} />);
    expect((await screen.findByRole('link', { name: /Create an account/ })).textContent).toBe('Create an accountYour holding comes along');
  });

  it('goes back to the sample in one tap, and a holding kept after that shows Mine again', async () => {
    saveLocalHoldings([BHP]);
    render(<PortfolioView data={visitor} sample={SAMPLE} />);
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

  it('a visitor who never tapped the switch stays on Mine after removing their last holding', async () => {
    render(<PortfolioView data={visitor} sample={SAMPLE} />);
    await screen.findAllByText('NVDA');
    await act(async () => {
      addLocalHolding(BHP);
    });
    await waitFor(() => expect(chosen()).toBe('Mine'));
    await act(async () => {
      removeLocalHolding('BHP.AX');
    });
    // Frame 3, Mine before anything is added: never the sample's holdings in its place.
    expect(await screen.findByText('Nothing of yours here yet')).toBeTruthy();
    expect(chosen()).toBe('Mine');
    expect(screen.queryByText('NVDA')).toBeNull();
    expect(sampleTag()).toHaveLength(0);
    expect(loadLocalHoldings()).toEqual([]);
  });

  it('a removal started on Mine still finishes after a switch to Sample, and the sample keeps its own row of that share', async () => {
    // The visitor keeps NVDA, which the sample holds too.
    saveLocalHoldings([{ symbol: 'NVDA', quantity: 3, averageBuyPrice: 90, purchaseDate: '2026-11-03' }]);
    render(<PortfolioView data={visitor} sample={SAMPLE} />);
    await waitFor(() => expect(chosen()).toBe('Mine'));
    await waitFor(() => expect(screen.getAllByLabelText('Remove NVDA').length).toBeGreaterThan(0));

    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    fireEvent.click(screen.getAllByLabelText('Remove NVDA')[0]);
    expect(screen.getByRole('status').textContent).toContain('Removed NVDA.');
    expect(rowsNaming('NVDA')).toHaveLength(0);
    // Still kept: the removal waits for the time to undo it.
    expect(loadLocalHoldings().map((held) => held.symbol)).toEqual(['NVDA']);

    await act(async () => {
      fireEvent.click(screen.getByRole('radio', { name: 'Sample' }));
    });
    expect(sampleTag()).toHaveLength(1);
    // The sample's NVDA is on screen while the visitor's own removal is still waiting.
    expect(rowsNaming('NVDA').length).toBeGreaterThan(0);

    await act(async () => {
      vi.advanceTimersByTime(UNDO_MS + 100);
    });
    vi.useRealTimers();
    await waitFor(() => expect(loadLocalHoldings()).toEqual([]));
    expect(chosen()).toBe('Sample');
    expect(rowsNaming('NVDA').length).toBeGreaterThan(0);
    // Back on Mine it is gone, and nothing puts it back.
    fireEvent.click(screen.getByRole('radio', { name: 'Mine' }));
    expect(await screen.findByText('Nothing of yours here yet')).toBeTruthy();
    expect(rowsNaming('NVDA')).toHaveLength(0);
  });

  it('is sent as this browser last showed it: Mine never draws the sample first', async () => {
    saveLocalHoldings([BHP]);
    const sent = renderToString(<PortfolioView data={visitor} sample={SAMPLE} start="mine" />);
    expect(sent).not.toContain('NVDA');
    expect(sent).toContain('Loading your holdings');
    render(<PortfolioView data={visitor} sample={SAMPLE} start="mine" />);
    expect((await screen.findAllByText('BHP.AX')).length).toBeGreaterThan(0);
    expect(rowsNaming('NVDA')).toHaveLength(0);
  });

  it('the sample says it is one on its chart, its map and its list, and none of them says it is yours', async () => {
    render(<PortfolioView data={visitor} sample={[NVDA, { ...NVDA, symbol: 'AMD' }]} />);
    expect((await screen.findAllByText('A sample against the S&P 500')).length).toBeGreaterThan(0);
    expect(screen.getByText(/The sample, sized by how much is held/)).toBeTruthy();
    expect(screen.getByText('Sample holdings')).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/Your holdings against|how much you hold|What you hold|Your largest names/);
  });

  it('a sample holding opened on a phone says it is a sample, and shows no plan and no trade of the visitor\'s own', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === '(max-width: 639px)', addEventListener: () => {}, removeEventListener: () => {} }));
    // The visitor keeps a trade and a plan in the same share on this device.
    localStorage.setItem('lyra.trades.v1', JSON.stringify([{ id: 't1', symbol: 'NVDA', side: 'buy', quantity: 3, price: 90, tradeDate: '2026-11-03', createdAt: '2026-11-03T01:00:00Z' }]));
    render(<PortfolioView data={visitor} sample={[{ ...NVDA, purchaseDate: '2025-02-03', splitNote: 'NVDA has split since it was bought.' }]} />);
    fireEvent.click(await screen.findByRole('button', { name: 'NVDA details' }));

    const opened = document.querySelector('[data-holding-page="NVDA"]') as HTMLElement;
    expect(opened.querySelectorAll('[data-page-sample]')).toHaveLength(1);
    const words = opened.textContent!.replace(/\u00a0/g, ' ');
    expect(words).toContain('since it was bought');
    expect(words).toContain('Shares8 shares');
    expect(words).toContain('Share of the sample');
    expect(words).toContain('Split after it was bought');
    // The name's link to its own page stays, and nothing speaks as if the reader held it.
    expect(within(opened).getByRole('list', { name: 'The sample holding' })).toBeTruthy();
    expect(words).not.toMatch(/\b[Yy]ou(r|rs)?\b|Trades/);
  });

  it('the cards that work on the reader\'s own holdings are left off the sample, and are there on Mine', async () => {
    saveLocalHoldings([BHP]);
    render(<PortfolioView data={visitor} sample={SAMPLE} />);
    expect(await screen.findByText('How your book is split')).toBeTruthy();
    expect(screen.getByText('Check a trade first')).toBeTruthy();

    fireEvent.click(screen.getByRole('radio', { name: 'Sample' }));
    await waitFor(() => expect(sampleTag()).toHaveLength(1));
    expect(screen.queryByText('How your book is split')).toBeNull();
    expect(screen.queryByText('Check a trade first')).toBeNull();
    expect(document.querySelector('[data-cgt-words]')).toBeNull();
  });

  it('is not drawn for an account, on Solo, or on a page that was handed no sample', async () => {
    saveLocalHoldings([BHP]);
    // Signed in after a look around: the holdings are the account's, whatever this device still keeps.
    const signedIn = render(<PortfolioView data={account} />);
    await screen.findAllByText('NVDA');
    noSwitch();
    expect(sampleTag()).toHaveLength(0);
    expect(screen.queryByRole('link', { name: /Create an account/ })).toBeNull();
    expect(screen.queryByText('BHP.AX')).toBeNull();
    signedIn.unmount();

    const device = render(<PortfolioView data={solo} />);
    await screen.findAllByText('BHP.AX');
    noSwitch();
    expect(screen.queryByRole('link', { name: /Create an account/ })).toBeNull();
    device.unmount();

    // A visitor on a page that has no sample to show: the holdings kept here, as before, with no switch.
    render(<PortfolioView data={visitor} />);
    await screen.findAllByText('BHP.AX');
    noSwitch();
    expect(sampleTag()).toHaveLength(0);
  });
});
