// @vitest-environment jsdom
/**
 * portfolio-holding.html: on a phone a tapped holding opens as a page of its own inside /portfolio, with
 * its worth, its state, its figures, its plan in a sheet, its dividends and its trades. Wider screens
 * open it in place (holding-opened-uplift.test.tsx).
 */
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { yearlyDividendWords } from '@/components/portfolio/DividendsPanel';
import { PortfolioView } from '@/components/portfolio/PortfolioView';
import { planRowWords } from '@/lib/holding-plans';
import { addLocalHolding } from '@/lib/local-portfolio';
import type { DashboardData } from '@/types/scanner';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));
vi.mock('@/components/portfolio/AddHoldingForm', () => ({ AddHoldingForm: () => null }));
vi.mock('@/lib/use-solo-quotes', () => {
  const quotes = {};
  return { useSoloQuotes: () => quotes };
});
vi.mock('@/lib/use-split-history', () => {
  const read = () => ({ splits: [] });
  return { useSplitHistory: () => read };
});

const DAY = 86_400_000;
const daysAgo = (days: number) => new Date(Date.now() - days * DAY).toISOString().slice(0, 10);
const paid = (...days: number[]) => days.map((day) => ({ exDate: daysAgo(day), amount: 0.01 }));
const nvdaActions = { currency: 'USD', splits: [], closes: {}, dividends: paid(330, 240, 150, 60), readAt: '2026-12-10T01:00:00Z' };

const holding = {
  id: 'lot-nvda', symbol: 'NVDA', quantity: 20, averagePrice: 100, currentPrice: 120, marketValue: 2400, unrealisedPnl: 400,
  unrealisedPnlPercent: 20, portfolioWeight: 25, signalScore: 55, scoreDelta: -16, signalStatus: 'no_signal',
  actionState: 'hold', rsi: 50, macdState: 'flat', riskState: 'neutral', currency: 'USD',
  explanation: { action: 'hold', triggeredBecause: [], missingConfirmation: [], riskNotes: [] },
};
const other = { ...holding, id: 'lot-amd', symbol: 'AMD', portfolioWeight: 75 };
const book = (extra: Record<string, unknown> = {}) => ({
  generatedFrom: 'supabase', mode: 'supabase', portfolio: [{ ...holding, ...extra }, other],
  signals: [{ symbol: 'NVDA', companyName: 'NVIDIA', priceChange1d: 2, sample: false }], latestRun: { timeframe: '1h' },
}) as unknown as DashboardData;
const solo = { portfolio: [], signals: [], mode: 'solo', generatedFrom: 'demo', latestRun: { timeframe: '1h' } } as unknown as DashboardData;

beforeEach(() => {
  const store = new Map<string, string>();
  const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) };
  Object.defineProperty(window, 'localStorage', { value: storage, configurable: true });
  vi.stubGlobal('localStorage', storage);
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === '(max-width: 639px)', addEventListener: () => {}, removeEventListener: () => {} }));
  vi.stubGlobal('fetch', async (url: string) => new Response(JSON.stringify(
    String(url) === '/api/trades' ? { ok: true, logs: [] }
      : String(url) === '/api/holdings/actions' ? { actions: { NVDA: nvdaActions } }
      : { ok: true, account: false, owner: null, plans: [] },
  )));
  window.history.replaceState(null, '', '/portfolio');
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const page = (symbol = 'NVDA') => document.querySelector(`[data-holding-page="${symbol}"]`) as HTMLElement;
const tapRow = (symbol = 'NVDA') => {
  fireEvent.click(screen.getByRole('button', { name: `${symbol} details` }));
  return page(symbol);
};
/** A sentence keeps its last two words together with a no-break space. */
const plain = (el: HTMLElement) => el.textContent!.replace(/\u00a0/g, ' ');
const gradients = () => [...document.querySelectorAll('a, button')].filter((el) => el.className.includes('--lyra-brand-gradient')).map((el) => el.textContent);

describe('a holding opened on a phone', () => {
  it('takes the place of the list, with Back, the name, its worth, its figures and one gradient button', async () => {
    render(<PortfolioView data={book()} />);
    const opened = tapRow();
    expect(document.querySelector('[data-view="list"]')).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Portfolio' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Add holding' })).toBeNull();
    const name = within(opened).getByRole('heading', { level: 1, name: 'NVIDIA' });
    expect(document.activeElement).toBe(name);

    await waitFor(() => expect(opened.textContent).toContain('US$0.80 a year'));
    const words = opened.textContent!;
    // This holding's 2% move came with no day, so the opened page prints no move for the day.
    const order = ['Portfolio', 'NVIDIA', 'Worth', 'US$2,400', 'Day not known', '+US$400 (+20.0%) since you bought', 'You hold20 shares', 'Average priceUS$100.00', 'PaidUS$2,000', 'Share of your book25%', 'Your plan', 'Dividends', 'Trades', 'Open NVDA', 'Edit', 'Remove'];
    const places = order.map((part) => words.indexOf(part));
    expect(words).not.toContain('(+2.0%)');
    expect(places).not.toContain(-1);
    expect(places).toEqual([...places].sort((a, b) => a - b));
    expect(gradients()).toEqual(['Open NVDA']);
    expect(within(opened).getByRole('link', { name: 'Open NVDA' }).getAttribute('href')).toBe('/tickers/NVDA');
    // No address of its own.
    expect(window.location.pathname + window.location.hash).toBe('/portfolio');
    expect(document.querySelector('[data-portfolio-source]')!.textContent).toBe('Gain is before tax. How it works');
  });

  it('on the list, gives each row its own day when the prices do not share one close, and none when they do', () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-12T03:00:00Z') });
    const rowDays = () => [...document.querySelectorAll('[data-view="list"] > li')].map((row) => row.querySelector('[data-testid="price-as-of"]')?.textContent ?? null);
    const friday = { priceBarDay: '2026-12-11', priceFinal: true, priceAsOf: '2026-12-11T21:00:00Z' };
    try {
      // NVDA closed on Friday and AMD on Thursday: no one day fits under the list, so each row says its own.
      const mixed = book(friday);
      mixed.portfolio[1] = { ...mixed.portfolio[1]!, priceBarDay: '2026-12-10', priceFinal: true, priceAsOf: '2026-12-10T21:00:00Z' };
      render(<PortfolioView data={mixed} />);
      // An older close may also be marked stale, so only the day is checked.
      expect(rowDays()).toEqual([expect.stringMatching(/^as of close, Fri 11 Dec/), expect.stringMatching(/^as of close, Thu 10 Dec/)]);
      expect(document.querySelector('[data-portfolio-source]')!.textContent).not.toMatch(/last close/);
      cleanup();
      // Both from Friday's close: the day is said once, under the list, and no row repeats it.
      const same = book(friday);
      same.portfolio[1] = { ...same.portfolio[1]!, ...friday };
      render(<PortfolioView data={same} />);
      expect(rowDays()).toEqual([null, null]);
      expect(document.querySelector('[data-portfolio-source]')!.textContent).toContain('Prices at the last close, Fri 11 Dec');
    } finally {
      vi.useRealTimers();
    }
  });

  it('dates its price in the last line', () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-12T03:00:00Z') });
    try {
      render(<PortfolioView data={book({ priceBarDay: '2026-12-11', priceFinal: true, priceAsOf: '2026-12-11T21:00:00Z' })} />);
      tapRow();
      expect(document.querySelector('[data-portfolio-source]')!.textContent).toBe('Price at the last close, Fri 11 Dec, Yahoo Finance. Gain is before tax. How it works');
    } finally {
      vi.useRealTimers();
    }
  });

  it('goes back to the list with the keyboard on the row it came from', async () => {
    render(<PortfolioView data={book()} />);
    tapRow();
    fireEvent.click(screen.getByRole('button', { name: 'Back to Portfolio' }));
    await waitFor(() => expect(page()).toBeNull());
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'NVDA details' }));
    expect(screen.getByRole('heading', { name: 'Portfolio' })).toBeTruthy();
  });

  it('goes back to the small chart it was opened from, not to the row that opens the same holding', async () => {
    render(<PortfolioView data={book()} />);
    const charts = await screen.findByRole('list', { name: 'A small chart for each holding' });
    const tile = () => within(screen.getByRole('list', { name: 'A small chart for each holding' })).getByRole('button', { name: /NVDA/ });
    expect(within(charts).queryByRole('link')).toBeNull();
    tile().focus();
    fireEvent.click(tile());
    expect(screen.queryByRole('list', { name: 'A small chart for each holding' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Back to Portfolio' }));
    await waitFor(() => expect(page()).toBeNull());
    expect(document.activeElement).toBe(tile());
  });

  it('goes back to the row it was opened from when the small charts were drawn while it was open', async () => {
    render(<PortfolioView data={book()} />);
    const chart = () => document.querySelector('[data-holding-tiles] button[data-open-holding="lot-nvda"]');
    expect(chart()).toBeNull();
    const row = screen.getByRole('button', { name: 'NVDA details' });
    row.focus();
    fireEvent.click(row);
    await waitFor(() => expect(chart()).not.toBeNull());
    fireEvent.click(screen.getByRole('button', { name: 'Back to Portfolio' }));
    await waitFor(() => expect(page()).toBeNull());
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'NVDA details' }));
  });

  it('goes back to the list from the Portfolio tab, which leads to this same page', () => {
    render(
      <>
        <PortfolioView data={book()} />
        <a href="/portfolio" onClick={(event) => event.preventDefault()}>Portfolio tab</a>
      </>,
    );
    tapRow();
    fireEvent.click(screen.getByText('Portfolio tab'));
    expect(page()).toBeNull();
    expect(screen.getByRole('button', { name: 'NVDA details' })).toBeTruthy();
  });

  it('opens on the list after a reload, and forgets the holding the entry named', () => {
    window.history.replaceState({ __NA: true, holdingView: 'lot-nvda' }, '', '/portfolio');
    render(<PortfolioView data={book()} />);
    expect(page()).toBeNull();
    expect(window.history.state).toEqual({ __NA: true });
  });

  it('says its state in one amber notice, a sentence to a line', () => {
    render(<PortfolioView data={book({ riskState: 'elevated_risk', explanation: { ...holding.explanation, riskNotes: ['Setup score fell from 71 to 55.'] } })} />);
    const notice = within(tapRow()).getByTestId('state-notice');
    expect(plain(notice)).toBe('Risk raised Setup score fell from 71 to 55.');
    expect(notice.querySelector('.bg-accent-tint')).toBeTruthy();
  });

  it('puts what a share split did in the place of the state', () => {
    render(<PortfolioView data={book({ riskState: 'elevated_risk', splitNote: 'NVDA split 10 for 1 after you bought.' })} />);
    const opened = tapRow();
    expect(plain(within(opened).getByTestId('split-note'))).toBe('Split after you bought NVDA split 10 for 1 after you bought.');
    expect(within(opened).queryByTestId('state-notice')).toBeNull();
  });

  it('never shows $0 for a figure it could not work out', () => {
    render(<PortfolioView data={book({ currentPrice: Number.NaN, marketValue: Number.NaN, unrealisedPnl: Number.NaN, unrealisedPnlPercent: Number.NaN, averagePrice: 0 })} />);
    const words = tapRow().textContent!;
    expect(words).toContain('Not priced yet');
    expect(words).toContain('No cost saved');
    expect(words).not.toMatch(/\$0(?!\.80)|NaN/);
  });

  it('goes back to the list on Remove, with Undo', async () => {
    render(<PortfolioView data={book()} />);
    fireEvent.click(within(tapRow()).getByRole('button', { name: 'Remove NVDA' }));
    await waitFor(() => expect(page()).toBeNull());
    expect(screen.queryByRole('button', { name: 'NVDA details' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.getByRole('button', { name: 'NVDA details' })).toBeTruthy();
  });

  it('logs a trade from a sheet on Solo, and offers no device-only log on an account', async () => {
    render(<PortfolioView data={book()} />);
    expect(within(tapRow()).queryByRole('button', { name: 'Log a trade in NVDA' })).toBeNull();
    cleanup();
    window.history.replaceState(null, '', '/portfolio');
    addLocalHolding({ symbol: 'NVDA', quantity: 5, averageBuyPrice: 100 });
    render(<PortfolioView data={solo} />);
    await screen.findByRole('button', { name: 'NVDA details' });
    fireEvent.click(within(tapRow()).getByRole('button', { name: 'Log a trade in NVDA' }));
    const sheet = await screen.findByRole('dialog', { name: 'Log a trade' });
    expect((within(sheet).getByLabelText(/Ticker/i) as HTMLInputElement).value).toBe('NVDA');
  });
});

describe('the way on from an opened holding to its ticker page', () => {
  const NOT_SCANNED = 'Lyra does not scan NVDA yet, so it has no score to open.';
  /** The same book, read with a scan that carries another name and not NVDA. */
  const outside = (more: Record<string, unknown> = {}) =>
    ({ ...book(), signals: [{ symbol: 'AMD', companyName: 'AMD', priceChange1d: 1, sample: false }], ...more }) as unknown as DashboardData;

  it('is Open for a name the scan carries, and says nothing about the scan', () => {
    render(<PortfolioView data={book()} />);
    const opened = tapRow();
    expect(within(opened).getByRole('link', { name: 'Open NVDA' }).getAttribute('href')).toBe('/tickers/NVDA');
    expect(plain(opened)).not.toMatch(/does not scan|cannot say/);
  });

  it('is not offered for a name the scan does not carry, and the page says why', () => {
    render(<PortfolioView data={outside()} />);
    const opened = tapRow();
    expect(within(opened).queryByRole('link', { name: 'Open NVDA' })).toBeNull();
    expect(opened.querySelector('a[href="/tickers/NVDA"]')).toBeNull();
    expect(within(opened).getByText(NOT_SCANNED)).toBeTruthy();
    // With no Open, no button on the page is the gradient one.
    expect(gradients()).toEqual([]);
    // The rest of the page is as it was: its figures and the three actions under them.
    expect(within(opened).getByRole('link', { name: 'Edit NVDA' })).toBeTruthy();
    expect(within(opened).getByRole('button', { name: 'Remove NVDA' })).toBeTruthy();
  });

  it('says a name the last scan read had too little data for a score, with the day, and not that it is not scanned', () => {
    const latestRun = { finishedAt: '2026-12-23T20:05:00Z', unscored: { tooLittleData: ['NVDA'], other: [] } };
    render(<PortfolioView data={outside({ latestRun })} />);
    const opened = tapRow();
    expect(within(opened).queryByRole('link', { name: 'Open NVDA' })).toBeNull();
    expect(within(opened).getByText('Lyra scanned NVDA on Thu 24 Dec, but there was not enough data for a score.')).toBeTruthy();
    expect(plain(opened)).not.toMatch(/does not scan/);
  });

  it('is not offered for a name Lyra no longer covers, with no second line about the scan', () => {
    render(<PortfolioView data={book({ retired: true })} />);
    const opened = tapRow();
    expect(within(opened).queryByRole('link', { name: 'Open NVDA' })).toBeNull();
    expect(plain(opened)).toContain('No longer covered, not priced');
    expect(plain(opened)).not.toMatch(/does not scan|cannot say/);
  });

  it('says what became of a name that ended, with the date and the source, and offers the new ticker', () => {
    render(<PortfolioView data={book({ symbol: 'PSTG', retired: true })} />);
    const opened = tapRow('PSTG');
    expect(plain(opened)).toContain('Trades as P since 17 Apr 2026, not priced');
    expect(plain(opened)).toContain('Your holding is kept as you saved it. To see its price here, add it as P and remove PSTG.');
    expect(within(opened).getByRole('link', { name: /Everpure/ }).getAttribute('href')).toMatch(/^https:\/\/www\.everpuredata\.com\//);
  });

  it('claims neither when the scan could not be read', () => {
    render(<PortfolioView data={outside({ unavailable: true })} />);
    const opened = tapRow();
    expect(within(opened).queryByRole('link', { name: 'Open NVDA' })).toBeNull();
    expect(plain(opened)).not.toMatch(/does not scan/);
    expect(within(opened).getByText('Data unavailable: Lyra could not read its scan, so it cannot say whether it scans NVDA.')).toBeTruthy();
  });
});

describe('the plan of an opened holding', () => {
  it('is written in a sheet that takes the gradient, then read back on its row', async () => {
    render(<PortfolioView data={book()} />);
    const opened = tapRow();
    fireEvent.click(await within(opened).findByRole('button', { name: 'Add plan for NVDA' }));
    const sheet = await screen.findByRole('dialog', { name: 'Your plan for NVIDIA' });
    expect(document.activeElement).toBe(within(sheet).getByLabelText('Why you own it'));
    expect(gradients()).toEqual(['Save plan']);
    expect((within(sheet).getByLabelText(/^Range to/) as HTMLInputElement).placeholder).toBe('Optional');
    expect(sheet.textContent).toContain('Saved on this device only. How it works');

    fireEvent.change(within(sheet).getByLabelText('Why you own it'), { target: { value: 'chips' } });
    fireEvent.change(within(sheet).getByLabelText(/^Your level/), { target: { value: '110' } });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Save plan' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(window.localStorage.getItem('lyra.holding.plans')).toContain('"level":110');
    expect(within(page()).getByText('Above your level of US$110.00')).toBeTruthy();
    expect(within(page()).getByRole('button', { name: 'Edit plan for NVDA' })).toBeTruthy();
    expect(screen.getByText('Plan saved on this device.')).toBeTruthy();
    expect(gradients()).toEqual(['Open NVDA']);
  });

  it('is on its row the moment the sheet closes, with no moment where the row still offers to add one', async () => {
    render(<PortfolioView data={book()} />);
    fireEvent.click(await within(tapRow()).findByRole('button', { name: 'Add plan for NVDA' }));
    const sheet = await screen.findByRole('dialog', { name: 'Your plan for NVIDIA' });
    fireEvent.change(within(sheet).getByLabelText(/^Your level/), { target: { value: '110' } });
    const late: string[] = [];
    const watch = new MutationObserver(() => {
      const words = plain(page());
      if (!screen.queryByRole('dialog') && !words.includes('Above your level of US$110.00')) late.push(words);
    });
    watch.observe(document.body, { childList: true, subtree: true, characterData: true });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Save plan' }));
    await within(page()).findByText('Above your level of US$110.00');
    watch.disconnect();
    expect(late).toEqual([]);
  });

  it('saves nothing on Cancel', async () => {
    render(<PortfolioView data={book()} />);
    fireEvent.click(await within(tapRow()).findByRole('button', { name: 'Add plan for NVDA' }));
    const sheet = await screen.findByRole('dialog', { name: 'Your plan for NVIDIA' });
    fireEvent.change(within(sheet).getByLabelText('Why you own it'), { target: { value: 'chips' } });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(window.localStorage.getItem('lyra.holding.plans')).toBeNull();
  });

  it('gives the review date while it is ahead, then where the price stands', () => {
    const plan = { symbol: 'NVDA', reason: '', level: 110, reviewDate: '2027-01-15' };
    const above = { text: 'Above your level of US$110.00', due: false };
    expect(planRowWords(plan, above)).toBe('Review 15 Jan · Above your level of US$110.00');
    expect(planRowWords({ ...plan, level: null }, { text: 'Review date 2027-01-15', due: false })).toBe('Review 15 Jan');
    expect(planRowWords(plan, { text: 'Review due · Above your level of US$110.00', due: true })).toBe('Review due · Above your level of US$110.00');
    expect(planRowWords({ ...plan, level: null, reviewDate: null }, { text: 'Plan has no level or review date', due: false })).toBe('Plan saved');
  });
});

describe('what a holding pays in a year', () => {
  const held = { symbol: 'NVDA', quantity: 20 };
  it('is the last 12 months of dividends on the shares held now', () => {
    expect(yearlyDividendWords(held, { NVDA: nvdaActions })).toEqual({ text: 'US$0.80 a year', counted: true });
    // One older than a year, and one still to come, are left out.
    expect(yearlyDividendWords(held, { NVDA: { ...nvdaActions, dividends: paid(400, 60, -30) } }).text).toBe('US$0.20 a year');
  });

  it('is words, never a figure, when Lyra cannot be sure of it', () => {
    expect(yearlyDividendWords(held, 'loading').text).toBe('Reading dividends');
    expect(yearlyDividendWords(held, null).text).toBe('Data unavailable');
    expect(yearlyDividendWords(held, { NVDA: { ...nvdaActions, dividends: [] } }).text).toBe('None in the last 12 months');
    expect(yearlyDividendWords({ ...held, splitCheck: 'pending' }, { NVDA: nvdaActions }).text).toBe('4 in the last 12 months');
    // Pence are not pounds.
    expect(yearlyDividendWords(held, { NVDA: { ...nvdaActions, currency: 'GBp' } }).text).toBe('4 in the last 12 months');
  });
});
