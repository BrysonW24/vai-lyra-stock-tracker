// @vitest-environment jsdom
/**
 * Your book on Home (founder, 24 Dec: "my first impression"): the total, its latest move, and the
 * S&P 500's move beside it. What is not known is said in words, never drawn as zero or as nothing.
 */
import { cleanup, render, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SimpleBook, indexMove } from '@/components/simple/SimpleBook';
import { demoDashboardData } from '@/lib/demo-data';
import { demoMarketContext, type MarketContextSnapshot } from '@/lib/market-context';
import type { LocalQuotes } from '@/lib/local-dashboard';
import type { DashboardData } from '@/types/scanner';

// A closed session goes by its weekday for a week and by its date after that, so these days are read soon after.
beforeEach(() => void vi.useFakeTimers({ now: new Date('2026-12-24T10:00:00Z'), toFake: ['Date'] }));
afterEach(() => void vi.useRealTimers());

vi.mock('next/link', () => ({ default: ({ href, children, ...props }: { href: string; children: ReactNode }) => <a href={href} {...props}>{children}</a> }));
vi.mock('@/lib/local-portfolio', () => ({
  loadLocalHoldings: () => ['NVDA', 'MSFT'].map((symbol) => ({ symbol, quantity: 10, averageBuyPrice: 150 })),
  PORTFOLIO_CHANGED_EVENT: 'portfolio-changed',
}));
vi.mock('@/lib/onboarding-summary', () => ({ loadOnboardingSummary: () => null }));
vi.mock('@/lib/use-split-history', () => ({ useSplitHistory: () => () => undefined }));

const asOf = '2026-12-23T21:00:00Z';
let quotes: LocalQuotes = {};
vi.mock('@/lib/use-solo-quotes', () => ({ useSoloQuotes: () => quotes }));

const data: DashboardData = { ...demoDashboardData, mode: 'solo', signals: [], portfolio: [], watchlist: [], unavailable: false };
const live: MarketContextSnapshot = { ...demoMarketContext, source: 'live', sp500ChangePct: -0.31 };
const priced = (price: number, changePercent?: number) => ({ price, changePercent, currency: 'USD', asOf, splitsRead: 'ok' as const });

afterEach(cleanup);

describe('Your book on Home', () => {
  it("shows the book's move in dollars and percent, coloured, with the S&P 500's move beside it", async () => {
    quotes = { NVDA: priced(180, 2), MSFT: priced(400, -2) };
    const { container } = render(<SimpleBook data={data} market={live} />);
    await waitFor(() => expect(container.textContent).toContain('US$5,800'));
    expect(container.textContent).toContain('Your portfolio on Wednesday');
    expect(container.textContent).toContain('-0.8%-US$46 · S&P 500 -0.3%');
    expect(container.textContent).not.toContain('not known');
    // The day's percent and its dollars are drawn in the falling colour; the index beside them is quiet.
    const falling = [...container.querySelectorAll('.text-negative-soft')].map((node) => node.textContent);
    expect(falling).toEqual(['-0.8%', '-US$46']);
  });

  // One unread holding used to blank the whole move. The part that was read is now shown as a part, with the
  // count and the name that was not read (Lyra-comms, 24 Dec: not known is never zero, and never nothing).
  it("shows the move of the holdings that were read, as N of M, when one holding's move was not read", async () => {
    quotes = { NVDA: priced(180, 2), MSFT: priced(400) };
    const { container } = render(<SimpleBook data={data} market={live} />);
    await waitFor(() => expect(container.textContent).toContain('US$5,800'));
    // NVDA: 1,800 now, 1,764.71 before a 2% rise.
    expect(container.textContent).toContain('+US$35');
    expect(container.textContent).toContain('1 of 2 holdings on Wednesday+US$35');
    expect(container.textContent).not.toContain('No move read for');
    expect(container.textContent).not.toMatch(/Latest move not known|partial/i);
    // A part is never given as the book's percent, and the unread name is never a zero.
    expect(container.textContent).not.toMatch(/[+-](US)?\$0\b|(?<!-)\b0\.0%|\+\d+\.\d%/);
    expect(container.textContent).toContain('S&P 500 -0.3%');
  });

  it('says the latest move is not known when no holding had a move read', async () => {
    quotes = { NVDA: priced(180), MSFT: priced(400) };
    const { container } = render(<SimpleBook data={data} market={live} />);
    await waitFor(() => expect(container.textContent).toContain('US$5,800'));
    expect(container.textContent).toContain('Latest move not known');
    expect(container.textContent).not.toMatch(/[+-](US)?\$\d/);
  });

  it('says the S&P 500 move is not known when the market read failed or carries no figure', async () => {
    quotes = { NVDA: priced(180, 2), MSFT: priced(400, -2) };
    for (const market of [undefined, { ...live, source: 'unavailable' as const }, { ...live, sp500ChangePct: null }]) {
      const { container, unmount } = render(<SimpleBook data={data} market={market} />);
      await waitFor(() => expect(container.textContent).toContain('US$5,800'));
      expect(container.textContent).toContain('S&P 500 not read');
      expect(container.textContent).not.toMatch(/S&P 500 [+-]?\d/);
      unmount();
    }
  });
});

describe('the index figure', () => {
  it('counts only a figure that was read: example figures show on the demo tour alone, marked as a sample', () => {
    expect(indexMove(live, false)).toEqual({ pct: -0.31, sample: false });
    expect(indexMove(demoMarketContext, false)).toBeNull();
    expect(indexMove(demoMarketContext, true)).toEqual({ pct: demoMarketContext.sp500ChangePct, sample: true });
    expect(indexMove({ ...live, sp500ChangePct: 0 }, false)).toEqual({ pct: 0, sample: false });
  });
  describe('a signed-in account', () => {
    const holding = (symbol: string, marketValue: number, dayChangePct?: number | null) =>
      ({ ...demoDashboardData.portfolio[0], id: symbol, symbol, quantity: 10, currentPrice: marketValue / 10, marketValue, scanned: false, currency: 'USD', dayChangePct });
    const account = (portfolio: ReturnType<typeof holding>[]): DashboardData =>
      ({ ...demoDashboardData, mode: 'supabase', generatedFrom: 'supabase', signals: [], watchlist: [], unavailable: false, baseCurrency: 'USD', portfolio } as DashboardData);

    it("shows the book's move when every holding outside the scan carries its quote's day change", async () => {
      const { container } = render(<SimpleBook data={account([holding('VOO', 5100, 2), holding('IVV', 4900, -2)])} market={live} />);
      await waitFor(() => expect(container.textContent).toContain('US$10,000'));
      expect(container.textContent).toContain('0.0%US$0');
      expect(container.textContent).not.toMatch(/not known|[+-]0\.0%|[+-](US)?\$0/);
    });

    // Every figure names its age: a book whose moves are from different days claims no single day.
    it('names the day when every move is from it, and no single day when an ASX holding closed on another', async () => {
      const usClose = { priceAsOf: '2026-12-23T21:00:00Z' }; // Wednesday's New York close.
      const same = account([{ ...holding('VOO', 5100, 2), ...usClose }, { ...holding('IVV', 4900, -2), ...usClose }]);
      const first = render(<SimpleBook data={same} market={live} />);
      await waitFor(() => expect(first.container.textContent).toContain('Your portfolio on Wednesday0.0%US$0'));
      cleanup();
      const mixed = account([{ ...holding('VOO', 5100, 2), ...usClose }, { ...holding('BHP.AX', 4900, -2), currency: 'USD', priceSessionDate: '2026-12-24' }]);
      const second = render(<SimpleBook data={mixed} market={live} />);
      await waitFor(() => expect(second.container.textContent).toContain('Your portfolio, latest session0.0%US$0'));
      expect(second.container.textContent).not.toMatch(/on (Wednesday|Thursday)/);
    });

    it('names no day on the part line either when the read moves are from different days', async () => {
      const book = account([{ ...holding('VOO', 5100, 2), priceAsOf: '2026-12-23T21:00:00Z' }, { ...holding('BHP.AX', 2900, 1), priceSessionDate: '2026-12-24' }, holding('IVV', 2000, null)]);
      const { container } = render(<SimpleBook data={book} market={live} />);
      await waitFor(() => expect(container.textContent).toContain('US$10,000'));
      expect(container.textContent).toContain('2 of 3 holdings, latest session');
      expect(container.textContent).not.toContain('No move read for');
      expect(container.textContent).not.toMatch(/holdings (today|on )/);
    });

    it('counts the unread names when there are many, and never lists them all', async () => {
      const unread = ['AAA', 'BBB', 'CCC', 'DDD'].map((symbol) => holding(symbol, 1000, null));
      const { container } = render(<SimpleBook data={account([holding('VOO', 6000, 2), ...unread])} market={live} />);
      await waitFor(() => expect(container.textContent).toContain('US$10,000'));
      expect(container.textContent).toContain('1 of 5 holdings, latest session');
      expect(container.textContent).not.toContain('No move read for');
      expect(container.textContent).not.toContain('AAA');
    });

    // A scanned name whose move was not read has no figure. For the book that is not known, never a flat day.
    it('does not count a scanned holding whose signal carried no day change as a flat day', async () => {
      const signal = (symbol: string, over: object) => ({ ...demoDashboardData.signals[0], symbol, sample: false, ...over });
      const book = { ...account([holding('VOO', 5100), holding('IVV', 4900)]), signals: [signal('VOO', { priceChange1d: 2 }), signal('IVV', { priceChange1d: Number.NaN })] } as DashboardData;
      const { container } = render(<SimpleBook data={book} market={live} />);
      await waitFor(() => expect(container.textContent).toContain('US$10,000'));
      expect(container.textContent).toContain('+US$100');
      expect(container.textContent).toContain('1 of 2 holdings');
      expect(container.textContent).not.toContain('No move read for');
      // A real flat day still counts: the whole book's move is given.
      cleanup();
      const flat = { ...book, signals: [signal('VOO', { priceChange1d: 2 }), signal('IVV', { priceChange1d: 0 })] } as DashboardData;
      const second = render(<SimpleBook data={flat} market={live} />);
      await waitFor(() => expect(second.container.textContent).toContain('+1.0%+US$100'));
    });

    it('shows the read part as N of M when one holding carries no day change', async () => {
      const { container } = render(<SimpleBook data={account([holding('VOO', 5100, 2), holding('IVV', 4900, null)])} market={live} />);
      await waitFor(() => expect(container.textContent).toContain('US$10,000'));
      expect(container.textContent).toContain('+US$100');
      expect(container.textContent).toContain('1 of 2 holdings');
      expect(container.textContent).not.toContain('No move read for');
    });
  });
});
