// @vitest-environment jsdom
/**
 * The portfolio screen for someone new to it: the plan editor works from the keyboard and says what
 * is wrong, an empty book is one card, and nothing reads as an answer while prices are still loading.
 */
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HoldingPlans } from '@/components/portfolio/HoldingPlans';
import { PortfolioView } from '@/components/portfolio/PortfolioView';
import type { DashboardData } from '@/types/scanner';

const lookups: Array<(body: unknown) => void> = [];
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock('@/lib/use-split-history', () => ({ useSplitHistory: () => () => ({ splits: [] }) }));
vi.mock('@/components/portfolio/AddHoldingForm', () => ({ AddHoldingForm: () => null }));

vi.mock('@/components/portfolio/PortfolioFrame', () => ({ PortfolioFrame: () => <p>Not counted: none</p> }));
// The price lookup answers only when the test says so, to hold the screen in its loading state.
vi.mock('@/lib/request-quote', () => ({
  NOT_COVERED: 'Lyra no longer covers this name.',
  requestTickerLookup: () => new Promise((resolve) => lookups.push((body) => resolve(new Response(JSON.stringify(body))))),
}));
vi.mock('@/lib/request-holding-actions', () => ({
  holdingsKey: (held: Array<{ symbol: string }>) => held.map((h) => h.symbol).join(','),
  requestHoldingActions: async () => ({ 'BHP.AX': { currency: 'AUD', splits: [], dividends: [] } }),
}));

// Node's own `localStorage` global shadows jsdom's and is undefined without a flag.
beforeEach(() => {
  lookups.length = 0;
  const store = new Map<string, string>();
  Object.defineProperty(window, 'localStorage', {
    value: { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => void store.set(key, value), removeItem: (key: string) => void store.delete(key) },
    configurable: true,
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const TODAY = '2026-12-07';
const held = [{ symbol: 'BHP.AX', currency: 'AUD' }];
const solo = { generatedFrom: 'solo', mode: 'solo', portfolio: [], signals: [], latestRun: { timeframe: '1d' } } as unknown as DashboardData;

describe('the plan editor, from the keyboard', () => {
  it('puts focus in the first box when it opens, closes on Escape, and hands focus back to the button', async () => {
    render(<HoldingPlans holdings={held} solo todayIso={TODAY} />);
    const opener = await screen.findByRole('button', { name: 'Add plan for BHP.AX' });
    opener.focus();
    fireEvent.click(opener);
    const reason = screen.getByLabelText('Why you own it');
    expect(document.activeElement).toBe(reason);

    fireEvent.keyDown(reason, { key: 'Escape' });
    expect(screen.queryByLabelText('Why you own it')).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Add plan for BHP.AX' }));
  });

  it('says under the box what is wrong, and saves nothing until it is right', async () => {
    render(<HoldingPlans holdings={held} solo todayIso={TODAY} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Add plan for BHP.AX' }));

    // Empty: it used to close without a word.
    fireEvent.click(screen.getByRole('button', { name: 'Save plan' }));
    expect(screen.getByText('Nothing to save yet. Fill in at least one box, or press Cancel.')).toBeTruthy();
    expect(screen.getByLabelText('Why you own it')).toBeTruthy();

    // A level of 0 or less used to be dropped silently; a past review date used to be kept.
    const level = screen.getByLabelText(/^Your level/);
    fireEvent.change(level, { target: { value: '-5' } });
    fireEvent.change(screen.getByLabelText('Review date'), { target: { value: '2026-01-01' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save plan' }));
    const levelError = screen.getByText('Your level must be a price above 0.');
    expect(level.getAttribute('aria-invalid')).toBe('true');
    expect(level.getAttribute('aria-describedby')).toBe(levelError.id);
    expect(screen.getByText('That review date has passed. Pick today or a later day.')).toBeTruthy();
    expect(window.localStorage.getItem('lyra.holding.plans')).toBeNull();

    fireEvent.change(level, { target: { value: '40' } });
    fireEvent.change(screen.getByLabelText('Review date'), { target: { value: '2027-03-01' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save plan' }));
    expect((await screen.findByRole('status')).textContent).toBe('Plan saved on this device.');
    expect(window.localStorage.getItem('lyra.holding.plans')).toContain('2027-03-01');
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Edit plan for BHP.AX' }));
  });

  it('keeps a review date that was already saved, so an old plan can still be edited', async () => {
    window.localStorage.setItem('lyra.holding.plans', JSON.stringify([{ symbol: 'BHP.AX', reason: 'iron ore', level: 40, reviewDate: '2026-12-01' }]));
    render(<HoldingPlans holdings={held} solo todayIso={TODAY} />);
    const opener = await screen.findByRole('button', { name: 'Edit plan for BHP.AX' });
    opener.focus();
    fireEvent.click(opener);
    expect(document.activeElement).toBe(screen.getByLabelText('Why you own it'));
    fireEvent.change(screen.getByLabelText('Why you own it'), { target: { value: 'iron ore and copper' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save plan' }));
    expect(await screen.findByText('iron ore and copper')).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Edit plan for BHP.AX' }));
  });
});

describe('"Review due" in the holdings table', () => {
  it('is a button that opens that holding\'s plan with focus in the first box', async () => {
    const holding = {
      symbol: 'NVDA', quantity: 2, averagePrice: 100, currentPrice: 130, marketValue: 260, unrealisedPnl: 60, unrealisedPnlPercent: 30,
      portfolioWeight: 100, signalScore: 50, scoreDelta: 0, signalStatus: 'watch', actionState: 'hold', rsi: 45, macdState: 'rising',
      riskState: 'neutral', suggestedAction: 'hold', currency: 'USD', explanation: { riskNotes: [] },
    };
    window.localStorage.setItem('lyra.holding.plans', JSON.stringify([{ symbol: 'NVDA', reason: 'chips', level: null, reviewDate: '2020-01-01' }]));
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ ok: true, account: false, owner: null, plans: [] })));
    const data = { portfolio: [holding], signals: [], mode: 'supabase', generatedFrom: 'supabase', latestRun: { timeframe: '1h' } } as unknown as DashboardData;
    const { container } = render(<PortfolioView data={data} />);

    const table = container.querySelector('[data-view="table"]') as HTMLElement;
    const due = await within(table).findByRole('button', { name: 'Review due. Open your plan for NVDA' });
    fireEvent.click(due);
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText('Why you own it')));
    expect((screen.getByLabelText('Why you own it') as HTMLTextAreaElement).value).toBe('chips');
  });
});

describe('a Solo book on first open', () => {
  it('is one card with one action when it is empty, not a grid of zeros', () => {
    render(<PortfolioView data={solo} />);
    expect(screen.getByText('No holdings yet.')).toBeTruthy();
    expect(screen.getByText('Add one to see what it is worth.')).toBeTruthy();
    const form = document.getElementById('add-holding')!;
    expect(form.classList.contains('hidden')).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Add holding' }));
    expect(form.classList.contains('hidden')).toBe(false);
    expect(screen.getByRole('heading', { name: 'Add holding' })).toBeTruthy();
    expect(screen.queryByText('No holdings yet.')).toBeNull();
    expect(screen.getByText('Fees, date and a note are behind More.', { exact: false })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByRole('heading', { name: 'Portfolio' })).toBeTruthy();
    expect(screen.getByText('No holdings yet.')).toBeTruthy();
    const page = document.body.textContent ?? '';
    // No zero total in any form: book money is drawn in whole dollars now.
    for (const words of ['Total value', 'Worth now', '$0', 'Strong', 'Risky', 'Scan timeframe', 'Cost basis']) expect(page).not.toContain(words);
  });

  it('brings a selected broker holding back to the empty book with its cost and real quote', async () => {
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ ok: false, demo: true })));
    render(<PortfolioView data={solo} />);
    fireEvent.click(screen.getByRole('button', { name: 'Import from a broker' }));
    // The add form opens with the import already open under its link, and the link holds the focus.
    const link = screen.getByRole('button', { name: 'Import from a broker' });
    expect(link.getAttribute('aria-expanded')).toBe('true');
    expect(document.activeElement).toBe(link);
    const card = document.getElementById(link.getAttribute('aria-controls')!)!;
    fireEvent.click(link);
    expect(card.hidden).toBe(true);
    fireEvent.click(link);
    expect(card.hidden).toBe(false);
    const file = 'Symbol,Quantity,Price,Fees\nBHP.AX,10,40,5\nNVDA,1,100,0';
    fireEvent.change(screen.getByLabelText(/choose a file/i), {
      target: { files: [{ name: 'lots.csv', size: file.length, text: async () => file }] },
    });
    fireEvent.click(await screen.findByRole('checkbox', { name: /NVDA/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Save 1 name' }));
    fireEvent.click(await screen.findByRole('button', { name: 'View holdings' }));
    const total = screen.getByRole('region', { name: 'Portfolio total' });
    expect(total.textContent).toContain('BHP.AX: A$405.00');
    expect(screen.queryByText('No holdings yet.')).toBeNull();
    expect(document.body.textContent).not.toContain('NVDA');
    await act(async () => {
      lookups.forEach((answer) => answer({ valid: true, price: 77.3, currency: 'AUD' }));
    });
    await waitFor(() => expect(total.textContent).toContain('A$773'));
    fireEvent.click(screen.getByRole('button', { name: 'Add holding' }));
    expect(screen.queryByText('Saved 1 name.')).toBeNull();
  });

  it('takes #add-holding off the address so that no later refresh puts it back', () => {
    // Next's patched replaceState skips an entry that carries its own state, and keeps the old address.
    window.history.replaceState({ __NA: true, __PRIVATE_NEXTJS_INTERNALS_TREE: ['tree'] }, '', '/portfolio#add-holding');
    const replaceState = vi.spyOn(window.history, 'replaceState');
    try {
      render(<PortfolioView data={solo} />);
      expect(screen.getByRole('heading', { name: 'Add holding' })).toBeTruthy();
      fireEvent.click(screen.getByRole('button', { name: 'Back' }));
      expect(window.location.hash).toBe('');
      expect(replaceState).toHaveBeenLastCalledWith(null, '', '/portfolio');
    } finally {
      replaceState.mockRestore();
      window.history.replaceState(null, '', '/');
    }
  });

  it('says it is reading prices until the read ends, never $0.00 or "not priced"', async () => {
    window.localStorage.setItem('lyra.portfolio.holdings', JSON.stringify([{ symbol: 'BHP.AX', quantity: 10, averageBuyPrice: 40.5, purchaseDate: '2026-11-03' }]));
    render(<PortfolioView data={solo} />);

    const total = screen.getByRole('region', { name: 'Portfolio total' });
    expect(total.textContent).toContain('Reading prices');
    expect(total.textContent).toContain('BHP.AX: A$405.00');
    expect(total.textContent).toContain('Current value and gain are unavailable');
    expect(total.textContent).not.toContain('A$773');
    const loading = document.body.textContent ?? '';
    // No zero total in either form: "$0" in whole dollars or "$0.00".
    expect(loading).not.toMatch(/\$0(?![\d,])/);
    expect(loading).not.toContain('not priced');
    expect(loading).toContain('Reading price');
    expect(loading).not.toContain('Not counted');
    expect(loading).not.toContain('since bought');

    await act(async () => {
      lookups.forEach((answer) => answer({ valid: true, price: 77.3, currency: 'AUD' }));
    });
    await waitFor(() => expect(total.textContent).toContain('A$773'));
    expect(document.body.textContent).not.toContain('Reading prices');
    expect(total.textContent).not.toContain('Saved cost as entered');
  });

  it('leaves out Strong, Risky and the scan timeframe for a book Lyra does not scan, one stat to a row', async () => {
    window.localStorage.setItem('lyra.portfolio.holdings', JSON.stringify([{ symbol: 'BHP.AX', quantity: 10, averageBuyPrice: 40.5, purchaseDate: '2026-11-03' }]));
    render(<PortfolioView data={solo} />);
    await act(async () => {
      lookups.forEach((answer) => answer({ valid: true, price: 77.3, currency: 'AUD' }));
    });
    const labels = [...document.querySelectorAll('[data-book-stats] dt')].map((dt) => dt.textContent);
    await waitFor(() => expect([...document.querySelectorAll('[data-book-stats] dd')].map((dd) => dd.textContent)).toContain('A$405.00'));
    expect(labels).toEqual(['Holdings', 'Since you bought', 'Cost basis', 'Last trade']);
    // On a phone the list is one column and no figure is cut short.
    const list = document.querySelector('[data-book-stats]') as HTMLElement;
    expect(list.className.split(' ')).toContain('grid-cols-1');
    for (const dd of list.querySelectorAll('dd')) expect(dd.className.split(' ')).not.toContain('truncate');
  });
});
