// @vitest-environment jsdom
/**
 * Look around on Portfolio, look-around-v3.html frames 5 and 6: the visitor's own holdings while their prices are
 * read, and when the read gave no answer. Neither draws a total, a gain or a chart, and nothing kept is lost.
 *
 * Every page is in the shape Production serves a visitor: mode 'supabase', an empty portfolio, the Look around
 * mark, and the sample handed over apart from `data.portfolio`. Each test keeps its own made-up names, since a
 * price that was read is remembered for a minute.
 */
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PortfolioView } from '@/components/portfolio/PortfolioView';
import { loadLocalHoldings, saveLocalHoldings } from '@/lib/local-portfolio';
import type { DashboardData, PortfolioHolding } from '@/types/scanner';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

/** What the price lookup answers, set by each test. */
let lookup: (symbol: string) => Promise<Response>;
const priced = (price: number) => new Response(JSON.stringify({ valid: true, price, currency: 'AUD' }));
const down = () => new Response(JSON.stringify({ valid: false, error: 'Too many lookups - wait a moment.' }), { status: 429 });
// What the route sends for a name the price source has nothing under: 200, with `notFound`.
const noListing = () => new Response(JSON.stringify({ valid: false, error: 'No dated market price found for QEB.AX.', notFound: true }));
// What it sends when the price source did not answer: also 200 and not valid, with no word on the listing.
const quiet = () => new Response(JSON.stringify({ valid: false, error: 'No dated market price found for this ticker.' }));

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: () => {} }) }));
vi.mock('@/lib/supabase/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/supabase/client')>()),
  isSupabaseConfigured: () => true,
}));
vi.mock('@/lib/use-split-history', () => ({ useSplitHistory: () => () => ({ splits: [] }) }));
vi.mock('@/components/portfolio/AddHoldingForm', () => ({ AddHoldingForm: () => null }));
// It reads five years of closes and offers its own Try again when it has none; it has its own tests.
vi.mock('@/components/portfolio/FallCards', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/components/portfolio/FallCards')>()), FallCards: () => null }));
// The same for the cards under it, which read the same closes.
vi.mock('@/components/portfolio/TogetherCards', () => ({ TogetherCards: () => null }));
vi.mock('@/components/portfolio/PortfolioFrame', () => ({ PortfolioFrame: () => null }));
vi.mock('@/components/portfolio/ImportHoldings', () => ({ ImportHoldings: () => null }));
vi.mock('@/lib/request-quote', () => ({
  NOT_COVERED: 'Lyra no longer covers this name.',
  requestTickerLookup: (symbol: string) => lookup(symbol),
}));
vi.mock('@/lib/request-holding-actions', () => ({
  holdingsKey: (held: Array<{ symbol: string }>) => held.map((h) => h.symbol).join(','),
  requestHoldingActions: async () => ({}),
}));

const SAMPLE = [{
  id: null, symbol: 'NVDA', quantity: 8, averagePrice: 100, currentPrice: 120, marketValue: 960, unrealisedPnl: 160,
  unrealisedPnlPercent: 20, portfolioWeight: 100, signalScore: 50, scoreDelta: 0, signalStatus: 'no_signal',
  actionState: 'hold', suggestedAction: 'Hold', rsi: 50, macdState: 'flat', riskState: 'neutral', currency: 'USD',
  explanation: { action: 'hold', triggeredBecause: [], missingConfirmation: [], riskNotes: [] },
} as unknown as PortfolioHolding];
const visitor = { generatedFrom: 'supabase', mode: 'supabase', lookAround: true, portfolio: [], signals: [], latestRun: { timeframe: '1h' } } as unknown as DashboardData;
const held = (symbol: string, quantity: number) => ({ symbol, quantity, averageBuyPrice: 40, purchaseDate: '2026-11-03' });

const shapes = () => document.querySelector('[data-state="reading-prices"]');
const total = () => screen.queryByRole('region', { name: 'Portfolio total' });
/** What the page shows. The plans card is kept in the page with the `hidden` attribute until a row asks for it. */
const text = () => {
  const page = document.body.cloneNode(true) as HTMLElement;
  page.querySelectorAll('[hidden]').forEach((node) => node.remove());
  // The kit sets a notice's headline and lines apart with a space that is not always a plain one.
  return (page.textContent ?? '').replace(/\s+/g, ' ');
};

beforeEach(() => {
  installMemoryStorage();
  vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ ok: true, account: false, owner: null, plans: [] })));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('Mine while its prices are read (frame 5)', () => {
  it('draws shapes only: no total, no gain, no row, no account row; then the priced page', async () => {
    const answers: Array<(response: Response) => void> = [];
    lookup = () => new Promise<Response>((answer) => answers.push(answer));
    saveLocalHoldings([held('QAA.AX', 10), held('QAB.AX', 5)]);
    render(<PortfolioView data={visitor} sample={SAMPLE} />);

    await waitFor(() => expect(shapes()).not.toBeNull());
    expect(shapes()?.getAttribute('aria-busy')).toBe('true');
    expect(within(shapes() as HTMLElement).getByText('Reading prices for your holdings')).toBeTruthy();
    expect(total()).toBeNull();
    expect(text()).not.toContain('QAA.AX');
    expect(text()).not.toContain('A$');
    expect(screen.queryByRole('link', { name: /Create an account/ })).toBeNull();
    expect(screen.queryByText('Prices could not be read just now')).toBeNull();
    expect(text()).toContain('Kept on this device, not in an account.');

    answers.forEach((answer) => answer(priced(100)));
    // 10 and 5 shares at 100.
    await waitFor(() => expect(total()?.textContent).toContain('A$1,500'));
    expect(shapes()).toBeNull();
    expect(screen.getByRole('link', { name: /Create an account/ })).toBeTruthy();
  });
});

describe('Mine when the prices could not be read (frame 6)', () => {
  it('says so, counts the holdings, lists each with its shares and no price, and draws no total', async () => {
    lookup = async () => down();
    saveLocalHoldings([held('QBA.AX', 60), held('QBB.AX', 150), held('QBC.AX', 2400), held('QBD.AX', 1)]);
    render(<PortfolioView data={visitor} sample={SAMPLE} />);

    expect(await screen.findByText('Prices could not be read just now')).toBeTruthy();
    expect(text()).toContain('4 holdings');
    expect(text()).toContain('No total until every price is read');
    expect(text()).toContain('So no chart or total is drawn.');
    expect(text()).toContain('Your holdings are still on this device.');
    const rows = within(screen.getByRole('region', { name: 'Your holdings' })).getAllByRole('listitem').map((row) => row.textContent);
    expect(rows).toEqual([
      expect.stringMatching(/QBA\.AX.*60 shares.*No price right nowQBA\.AX details/),
      expect.stringMatching(/QBB\.AX.*150 shares.*No price right nowQBB\.AX details/),
      expect.stringMatching(/QBC\.AX.*2,400 shares.*No price right nowQBC\.AX details/),
      expect.stringMatching(/QBD\.AX.*1 share(?!s).*No price right nowQBD\.AX details/),
    ]);
    expect(total()).toBeNull();
    expect(text()).not.toContain('A$');
    expect(shapes()).toBeNull();
    expect(screen.queryByRole('link', { name: /Create an account/ })).toBeNull();
    // Nothing kept on this device was touched.
    expect(loadLocalHoldings().map((holding) => holding.symbol)).toEqual(['QBA.AX', 'QBB.AX', 'QBC.AX', 'QBD.AX']);
  });

  it('"Try again" reads the prices once more, and a read that answers draws the priced page', async () => {
    lookup = async () => down();
    saveLocalHoldings([held('QCA.AX', 10)]);
    render(<PortfolioView data={visitor} sample={SAMPLE} />);
    expect(await screen.findByText('Prices could not be read just now')).toBeTruthy();
    expect(text()).toContain('1 holding');
    expect(text()).not.toContain('1 holdings');

    lookup = async () => priced(50);
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(total()?.textContent).toContain('A$500'));
    expect(screen.queryByText('Prices could not be read just now')).toBeNull();
  });

  it('a holding whose price was read shows it; the page still draws no total', async () => {
    lookup = async (symbol) => (symbol === 'QDA.AX' ? priced(20) : down());
    saveLocalHoldings([held('QDA.AX', 10), held('QDB.AX', 5)]);
    render(<PortfolioView data={visitor} sample={SAMPLE} />);
    expect(await screen.findByText('Prices could not be read just now')).toBeTruthy();
    const rows = within(screen.getByRole('region', { name: 'Your holdings' })).getAllByRole('listitem').map((row) => row.textContent);
    expect(rows).toEqual([expect.stringMatching(/QDA\.AX.*10 shares.*A\$20/), expect.stringMatching(/QDB\.AX.*5 shares.*No price right nowQDB\.AX details/)]);
    expect(total()).toBeNull();
    // The price that was read says where it is from, under the line on where the holdings are kept.
    const foot = document.querySelector('[data-portfolio-source]')!.textContent ?? '';
    expect(foot).toContain('Kept on this device, not in an account.');
    expect(foot).toContain('Yahoo Finance');
  });

  it('with no price read at all, the foot names no source: there is no price to credit', async () => {
    lookup = async () => down();
    saveLocalHoldings([held('QTA.AX', 10), held('QTB.AX', 5)]);
    render(<PortfolioView data={visitor} sample={SAMPLE} />);
    expect(await screen.findByText('Prices could not be read just now')).toBeTruthy();
    const foot = document.querySelector('[data-portfolio-source]')!.textContent ?? '';
    expect(foot).toContain('Kept on this device, not in an account.');
    expect(foot).not.toMatch(/Yahoo|Prices/);
  });

  it('says so when the price source did not answer, which the lookup sends as a plain "not valid"', async () => {
    lookup = async () => quiet();
    saveLocalHoldings([held('QFA.AX', 10), held('QFB.AX', 5)]);
    render(<PortfolioView data={visitor} sample={SAMPLE} />);
    expect(await screen.findByText('Prices could not be read just now')).toBeTruthy();
    expect(text()).toContain('2 holdings');
    expect(total()).toBeNull();
    expect(text()).not.toContain('A$');
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
    expect(loadLocalHoldings().map((holding) => holding.symbol)).toEqual(['QFA.AX', 'QFB.AX']);
  });

  it('one name the source has no price for does not keep the total off the page when another name was priced', async () => {
    // The source answered for QGA.AX, so it is up: QGB.AX is a name it has no dated price for, not a failed read.
    lookup = async (symbol) => (symbol === 'QGA.AX' ? priced(30) : quiet());
    saveLocalHoldings([held('QGA.AX', 10), held('QGB.AX', 5)]);
    render(<PortfolioView data={visitor} sample={SAMPLE} />);
    await waitFor(() => expect(total()?.textContent).toContain('A$300'));
    expect(screen.queryByText('Prices could not be read just now')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
  });

  it('a name with no listing is not a failed read: the page is drawn, with that name left out as before', async () => {
    lookup = async (symbol) => (symbol === 'QEA.AX' ? priced(30) : noListing());
    saveLocalHoldings([held('QEA.AX', 10), held('QEB.AX', 5)]);
    render(<PortfolioView data={visitor} sample={SAMPLE} />);
    await waitFor(() => expect(total()?.textContent).toContain('A$300'));
    expect(screen.queryByText('Prices could not be read just now')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
  });

  it('a name the source has no price for does not keep the total off the page when the scan prices another', async () => {
    // Only QPB.AX is looked up: the scan already has QPA.AX, so the lookups alone would say nothing was priced.
    lookup = async () => quiet();
    const signals = [{ symbol: 'QPA.AX', companyName: 'Example', close: 30, currency: 'AUD', score: 50, scoreDelta: 0, rsi: 50, priceChange1d: 0, status: 'no_signal', lastUpdated: '2026-12-23T05:10:00Z' }];
    saveLocalHoldings([held('QPA.AX', 10), held('QPB.AX', 5)]);
    render(<PortfolioView data={{ ...visitor, signals } as unknown as DashboardData} sample={SAMPLE} />);
    await waitFor(() => expect(total()?.textContent).toContain('A$300'));
    expect(screen.queryByText('Prices could not be read just now')).toBeNull();
    // The name left out is still said.
    expect(text()).toContain('QPB.AX');
  });

  it('a holding whose price never comes can still be changed or removed, and another added', async () => {
    lookup = async () => quiet();
    saveLocalHoldings([held('QRA.AX', 10)]);
    render(<PortfolioView data={visitor} sample={SAMPLE} />);
    expect(await screen.findByText('Prices could not be read just now')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Add holding' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Remove QRA.AX' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'QRA.AX details' }));
    expect(screen.getByRole('link', { name: 'Edit QRA.AX' }).getAttribute('href')).toBe('/holdings');
    fireEvent.click(screen.getByRole('button', { name: 'Remove QRA.AX' }));
    expect(await screen.findByText('Nothing of yours here yet')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Undo' })).toBeTruthy();
  });

  it('"Try again" shows it is reading until the answer is in', async () => {
    lookup = async () => down();
    saveLocalHoldings([held('QSA.AX', 10)]);
    render(<PortfolioView data={visitor} sample={SAMPLE} />);
    await screen.findByText('Prices could not be read just now');
    let answer: (response: Response) => void = () => {};
    lookup = () => new Promise<Response>((done) => { answer = done; });
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(shapes()).not.toBeNull());
    answer(down());
    expect(await screen.findByRole('button', { name: 'Try again' })).toBeTruthy();
    expect(shapes()).toBeNull();
  });
});
