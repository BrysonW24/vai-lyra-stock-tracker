// @vitest-environment jsdom
/**
 * The four places on Portfolio that go to something below cards that are still filling in. Each keeps it in view
 * while the page grows. How the hold itself works, and when it lets go, is in components/__tests__/hold-in-view.test.ts
 * and watchlist/__tests__/edit-form-holds-still.test.tsx.
 */
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useOpenedHolding } from '@/components/portfolio/HoldingPage';
import { HoldingPlans } from '@/components/portfolio/HoldingPlans';
import { PortfolioView } from '@/components/portfolio/PortfolioView';
import { TradeCheckRow } from '@/components/portfolio/TradeCheckRow';
import { oneNameLimit } from '@/lib/size-limit';
import { tradeCheckHref } from '@/lib/trade-check';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';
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

const holding = {
  id: 'lot-nvda', symbol: 'NVDA', quantity: 20, averagePrice: 100, currentPrice: 120, marketValue: 2400, unrealisedPnl: 400,
  unrealisedPnlPercent: 20, portfolioWeight: 25, signalScore: 55, scoreDelta: -16, signalStatus: 'no_signal',
  actionState: 'hold', rsi: 50, macdState: 'flat', riskState: 'neutral', currency: 'USD',
  explanation: { action: 'hold', triggeredBecause: [], missingConfirmation: [], riskNotes: [] },
};
const book = {
  generatedFrom: 'supabase', mode: 'supabase', portfolio: [holding, { ...holding, id: 'lot-amd', symbol: 'AMD', portfolioWeight: 75 }],
  signals: [], latestRun: { timeframe: '1h' },
} as unknown as DashboardData;

let watching = new Set<{ grow: () => void; seen: Element[] }>();
/** jsdom lays nothing out, so a test says when the page grew: only what watches the whole page hears of it. */
class PageObserver {
  private readonly entry: { grow: () => void; seen: Element[] };
  constructor(callback: ResizeObserverCallback) {
    this.entry = { grow: () => callback([], this as unknown as ResizeObserver), seen: [] };
  }
  observe(element: Element) {
    this.entry.seen.push(element);
    watching.add(this.entry);
  }
  unobserve() {}
  disconnect() {
    watching.delete(this.entry);
  }
}
const grow = (page: Element) => act(() => [...watching].filter(({ seen }) => seen.includes(page)).forEach((entry) => entry.grow()));

let phone = false;
let aligned: Array<{ target: Element; how: unknown; focus: Element | null }> = [];
beforeEach(() => {
  phone = false;
  aligned = [];
  watching = new Set();
  installMemoryStorage();
  vi.stubGlobal('ResizeObserver', PageObserver);
  vi.stubGlobal('matchMedia', () => ({ matches: phone, addEventListener: () => {}, removeEventListener: () => {} }));
  vi.stubGlobal('fetch', async (url: string) => new Response(JSON.stringify(String(url) === '/api/trades' ? { ok: true, logs: [] } : { ok: true, account: false, owner: null, plans: [], actions: {} })));
  Element.prototype.scrollIntoView = function (this: Element, how) { aligned.push({ target: this, how, focus: document.activeElement }); };
  window.history.replaceState(null, '', '/portfolio');
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
  Reflect.deleteProperty(document.documentElement, 'scrollBy');
  Reflect.deleteProperty(document.documentElement, 'scrollTo');
  window.history.replaceState(null, '', '/portfolio');
});

describe('Portfolio while its cards fill in', () => {
  it('keeps the holdings list at the top after "Every holding as a list", and again when it is asked for again', () => {
    const { container } = render(<PortfolioView data={book} />);
    const list = container.querySelector('[data-holdings-list]');
    const ask = () => fireEvent.click(screen.getByRole('button', { name: /Every holding as a list/ }));
    const atTheTop = { target: list, how: { block: 'start', behavior: 'instant' }, focus: list };
    ask();
    expect(aligned).toEqual([atTheTop]);
    grow(container);
    expect(aligned).toEqual([atTheTop, atTheTop]);
    ask();
    grow(container);
    // One hold at a time: the first is over, so the page growing once more puts the list back once more.
    expect(aligned).toHaveLength(4);
  });

  it('keeps the plan a row asked for in view, with its first box in focus', async () => {
    const plans = (n: number | null) => <HoldingPlans holdings={[{ symbol: 'NVDA', currency: 'USD' }]} only="NVDA" solo todayIso="2026-12-26" openRequest={n === null ? null : { symbol: 'NVDA', n }} />;
    const { container, rerender } = render(plans(null));
    await screen.findByRole('button', { name: 'Add plan for NVDA' });
    expect(aligned).toEqual([]);
    rerender(plans(1));
    const box = await screen.findByLabelText('Why you own it');
    const inView = { target: container.querySelector('section'), how: { block: 'nearest', behavior: 'instant' }, focus: box };
    expect(aligned).toEqual([inView]);
    grow(container);
    expect(aligned).toEqual([inView, inView]);
  });

  it('keeps the trade check a link opened at the top, with its box in focus', () => {
    window.history.replaceState(null, '', tradeCheckHref());
    const { container, unmount } = render(<ul><TradeCheckRow holdings={[]} base="AUD" limit={oneNameLimit()} /></ul>);
    const atTheTop = { target: container.querySelector('details'), how: { block: 'start', behavior: 'instant' }, focus: screen.getByLabelText('Ticker') };
    expect(aligned).toEqual([atTheTop]);
    grow(container);
    expect(aligned).toEqual([atTheTop, atTheTop]);
    unmount();
    expect(watching.size).toBe(0);
  });
});

describe('Back from a holding opened on a phone', () => {
  /** Where the holding's row is on the screen, and where the page was last told to go. */
  let top = 0;
  /** Whether the holding's small chart is on the screen too, above its row. */
  let chartShows = false;
  let wentTo: number | undefined;
  beforeEach(() => {
    phone = true;
    wentTo = undefined;
    chartShows = false;
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      const way = this instanceof HTMLElement && this.dataset.openHolding === 'lot-nvda';
      if (way && this.closest('[data-holding-tiles]')) return (chartShows ? { top: 40, bottom: 140, height: 100 } : { top: 0, bottom: 0, height: 0 }) as DOMRect;
      return (way ? { top, bottom: top + 64, height: 64 } : { top: 0, bottom: 0, height: 0 }) as DOMRect;
    });
    document.documentElement.scrollBy = ((how: ScrollToOptions) => { top -= how.top ?? 0; }) as typeof document.documentElement.scrollBy;
    document.documentElement.scrollTo = ((how: ScrollToOptions) => { wentTo = how.top; }) as typeof document.documentElement.scrollTo;
  });
  const openAndBack = async (whileOpen: () => void) => {
    fireEvent.click(screen.getByRole('button', { name: 'NVDA details' }));
    whileOpen();
    wentTo = undefined;
    fireEvent.click(screen.getByRole('button', { name: 'Back to Portfolio' }));
    await waitFor(() => expect(document.querySelector('[data-holding-page]')).toBeNull());
  };

  // The tap gives the row no focus here, as in Safari.
  it('puts the row back where it was on the screen, and keeps it there while the cards above it are drawn again', async () => {
    const { container } = render(<PortfolioView data={book} />);
    top = 300;
    // The cards come back as short outlines, so the row is higher up the page than it was.
    await openAndBack(() => { top = -420; });
    expect(top).toBe(300);
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'NVDA details' }));
    top += 180;
    grow(container);
    expect(top).toBe(300);
    expect(wentTo).toBeUndefined();
  });

  it('puts back the row that was tapped, not the small chart of the same holding that is on the screen above it', async () => {
    const { container } = render(<PortfolioView data={book} />);
    const chart = () => document.querySelector('[data-holding-tiles] button[data-open-holding="lot-nvda"]');
    await waitFor(() => expect(chart()).not.toBeNull());
    top = 300;
    chartShows = true;
    expect(document.activeElement).toBe(document.body);
    await openAndBack(() => { top = -420; });
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'NVDA details' }));
    expect(top).toBe(300);
    top += 180;
    grow(container);
    expect(top).toBe(300);
  });

  it('holds no row after the Portfolio tab, and goes to the place the page was at', async () => {
    const { container } = render(
      <>
        <PortfolioView data={book} />
        <a href="/portfolio" onClick={(event) => event.preventDefault()}>Portfolio tab</a>
      </>,
    );
    top = 300;
    fireEvent.click(screen.getByRole('button', { name: 'NVDA details' }));
    top = -420;
    wentTo = undefined;
    fireEvent.click(screen.getByText('Portfolio tab'));
    expect(document.querySelector('[data-holding-page]')).toBeNull();
    grow(container);
    expect(top).toBe(-420);
    expect(wentTo).toBe(0);
  });

  it('forgets the row pressed last time when the holding is opened from something that is no way back', async () => {
    function Ways() {
      const { openedKey, openHolding, closeHolding } = useOpenedHolding();
      const open = () => openHolding('lot-nvda');
      return (
        <>
          <button type="button" onClick={open}>Largest holding</button>
          {openedKey ? <button type="button" onClick={closeHolding}>Close</button> : <button type="button" data-open-holding="lot-nvda" onClick={open}>Row</button>}
        </>
      );
    }
    render(<Ways />);
    const openFrom = async (name: string) => {
      top = 300;
      fireEvent.click(screen.getByRole('button', { name }));
      top = -420;
      wentTo = undefined;
      fireEvent.click(screen.getByRole('button', { name: 'Close' }));
      // The browser steps back a moment later.
      await waitFor(() => expect(window.history.state).toBeNull());
    };
    await openFrom('Row');
    expect(top).toBe(300);
    expect(wentTo).toBeUndefined();
    await openFrom('Largest holding');
    expect(top).toBe(-420);
    expect(wentTo).toBe(0);
  });

  it('goes to the place the page was at when the row it was opened from is not on the screen', async () => {
    render(<PortfolioView data={book} />);
    top = 5_000;
    await openAndBack(() => {});
    expect(top).toBe(5_000);
    expect(wentTo).toBe(0);
  });
});
