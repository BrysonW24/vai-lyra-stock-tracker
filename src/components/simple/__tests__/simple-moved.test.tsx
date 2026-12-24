// @vitest-environment jsdom
/**
 * "What moved your portfolio today" on Home (home-v3.html, approved 24 Dec 2026): one bar a holding, in money.
 * The bars add up to the change on the card above, and a move that was not read is said, never drawn as nothing.
 */
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SimpleBook } from '@/components/simple/SimpleBook';
import { SimpleMoved } from '@/components/simple/SimpleMoved';
import { demoDashboardData } from '@/lib/demo-data';
import { bookDayChange, bookPartMove, holdingMoves } from '@/lib/home-book';
import type { LocalQuotes } from '@/lib/local-dashboard';
import { bookOf } from '@/lib/portfolio-totals';
import type { DashboardData, PortfolioHolding } from '@/types/scanner';

vi.mock('next/link', () => ({ default: ({ href, children, ...props }: { href: string; children: ReactNode }) => <a href={href} {...props}>{children}</a> }));
let onDevice: string[] = [];
vi.mock('@/lib/local-portfolio', () => ({
  loadLocalHoldings: () => onDevice.map((symbol) => ({ symbol, quantity: 10, averageBuyPrice: 150 })),
  PORTFOLIO_CHANGED_EVENT: 'portfolio-changed',
}));
vi.mock('@/lib/onboarding-summary', () => ({ loadOnboardingSummary: () => null }));
let quotes: LocalQuotes = {};
vi.mock('@/lib/use-solo-quotes', () => ({ useSoloQuotes: () => quotes }));

const TITLE = 'What moved your portfolio today';
const holding = (symbol: string, marketValue: number, dayChangePct: number | null, over: Partial<PortfolioHolding> = {}): PortfolioHolding =>
  ({ ...demoDashboardData.portfolio[0]!, id: symbol, symbol, quantity: 10, currentPrice: marketValue / 10, marketValue, scanned: false, currency: symbol.endsWith('.AX') ? 'AUD' : 'USD', dayChangePct, priceSessionDate: '2026-12-23', ...over });
const account = (portfolio: PortfolioHolding[], over: Partial<DashboardData> = {}): DashboardData =>
  ({ ...demoDashboardData, mode: 'supabase', generatedFrom: 'supabase', signals: [], watchlist: [], unavailable: false, baseCurrency: 'AUD', fx: { asOf: '23 Dec', usdPer: { AUD: 0.5 } }, portfolio, ...over });
/** Every bar as a reader sees it: the name, then the figure. */
const bars = () => within(screen.getByRole('list')).getAllByRole('listitem').map((row) => row.textContent);

beforeEach(() => {
  onDevice = [];
  quotes = {};
});
afterEach(cleanup);

describe('what moved your portfolio today', () => {
  // US$1,020 after a 2% rise is US$20, which is A$40 at 50 US cents to the dollar.
  const book = () => [holding('BHP.AX', 970, -3), holding('NVDA', 1020, 2), holding('CBA.AX', 1010, 1)];

  it("draws a bar for each holding in the total's money, the largest lift first and the largest drag last", () => {
    render(<SimpleMoved data={account(book())} />);
    expect(screen.getByRole('heading', { name: TITLE })).toBeTruthy();
    expect(bars()).toEqual(['NVDA+A$40', 'CBA.AX+A$10', 'BHP.AX-A$30']);
    expect(document.querySelectorAll('[data-bar="up"]')).toHaveLength(2);
    expect(document.querySelectorAll('[data-bar="down"]')).toHaveLength(1);
  });

  it('gives each name the colour of its size, not of its place in the list', () => {
    render(<SimpleMoved data={account(book())} />);
    // NVDA is the largest at A$2,040, then CBA.AX, then BHP.AX.
    const dot = (name: string) => within(screen.getByText(name).closest('li')!).getByText(name).previousElementSibling!.className.match(/bg-\S+/)?.[0];
    const first = [dot('NVDA'), dot('CBA.AX'), dot('BHP.AX')];
    expect(new Set(first).size).toBe(3);
    cleanup();
    // On another day the order of the bars turns round, and every colour stays with its name.
    render(<SimpleMoved data={account([holding('BHP.AX', 970, 3), holding('NVDA', 1020, -2), holding('CBA.AX', 1010, 1)])} />);
    expect(bars()).toEqual(['BHP.AX+A$28', 'CBA.AX+A$10', 'NVDA-A$42']);
    expect([dot('NVDA'), dot('CBA.AX'), dot('BHP.AX')]).toEqual(first);
  });

  it("adds up to the change the first card shows, in the account's own currency", () => {
    for (const baseCurrency of ['AUD', 'USD']) {
      const data = account(book(), { baseCurrency });
      const total = bookOf(data);
      const { moves } = holdingMoves(data, data.portfolio, {}, total);
      expect(moves.reduce((sum, move) => sum + move.money, 0)).toBeCloseTo(bookDayChange(data, data.portfolio, {}, total)!.money, 6);
    }
    render(<SimpleMoved data={account(book(), { baseCurrency: 'USD' })} />);
    expect(bars()).toEqual(['NVDA+$20', 'CBA.AX+$5', 'BHP.AX-$15']);
  });

  it('names a holding whose move was not read, and draws no bar for it', () => {
    const data = account([...book(), holding('CSL.AX', 500, null)]);
    render(<SimpleMoved data={data} />);
    expect(bars()).toEqual(['NVDA+A$40', 'CBA.AX+A$10', 'BHP.AX-A$30']);
    expect(document.body.textContent).toContain('CSL.AX: no move read.');
    const total = bookOf(data);
    const { moves } = holdingMoves(data, data.portfolio, {}, total);
    expect(moves.reduce((sum, move) => sum + move.money, 0)).toBeCloseTo(bookPartMove(data, data.portfolio, {}, total.currency)!.money, 6);
  });

  it('says why each of the others has no bar: no price, no exchange rate, an unclear share count', () => {
    render(
      <SimpleMoved
        data={account(
          [holding('CBA.AX', 1010, 1), holding('BHP.AX', 970, -3), holding('NVDA', 1020, 2), holding('AMD', Number.NaN, 2), holding('TSLA', Number.NaN, 2, { splitUnclear: true })],
          { fx: null },
        )}
      />,
    );
    expect(bars()).toEqual(['CBA.AX+A$10', 'BHP.AX-A$30']);
    for (const words of ['AMD: no price.', 'NVDA: no exchange rate.', 'TSLA: share count unclear after a split.']) expect(document.body.textContent).toContain(words);
  });

  it('counts a long list of unread names, and never lists them all', () => {
    render(<SimpleMoved data={account([...book(), ...['AAA', 'BBB', 'CCC', 'DDD'].map((symbol) => holding(symbol, 100, null))])} />);
    expect(document.body.textContent).toContain('4 holdings: no move read.');
    expect(document.body.textContent).not.toContain('AAA');
  });

  it('draws a flat holding as a flat day, with no sign and no bar', () => {
    render(<SimpleMoved data={account([holding('CBA.AX', 1010, 1), holding('BHP.AX', 970, 0)])} />);
    expect(bars()).toEqual(['CBA.AX+A$10', 'BHP.AXA$0']);
    expect(document.querySelectorAll('[data-bar]')).toHaveLength(1);
  });

  it('counts a share held in two lots once, and leaves it out whole when one lot has no move', () => {
    const lots = (second: number | null) => account([holding('CBA.AX', 1010, 1), holding('CBA.AX', 2020, second), holding('BHP.AX', 970, -3)]);
    render(<SimpleMoved data={lots(1)} />);
    expect(bars()).toEqual(['CBA.AX+A$30', 'BHP.AX-A$30']);
    cleanup();
    render(<SimpleMoved data={lots(null)} />);
    expect(bars()).toEqual(['BHP.AX-A$30']);
    expect(document.body.textContent).toContain('CBA.AX: no move read.');
  });

  it('keeps the largest moves of a long portfolio and puts the rest in one bar, so the bars still add up', () => {
    const many = Array.from({ length: 10 }, (_, at) => holding(`S${at}.AX`, 100 * (at + 1) * 1.01, 1));
    render(<SimpleMoved data={account(many)} />);
    // A$1 to A$10: the seven largest, then the A$1, A$2 and A$3 together.
    expect(bars()).toEqual(['S9.AX+A$10', 'S8.AX+A$9', 'S7.AX+A$8', 'S6.AX+A$7', 'S5.AX+A$6', 'S4.AX+A$5', 'S3.AX+A$4', '3 others+A$6']);
  });

  it("names the session, and claims no one day when Sydney's and New York's differ", () => {
    render(<SimpleMoved data={account(book())} />);
    expect(document.body.textContent).toContain("Wednesday's session");
    cleanup();
    render(<SimpleMoved data={account([holding('NVDA', 1020, 2), holding('CBA.AX', 1010, 1, { priceSessionDate: '2026-12-24' })])} />);
    expect(document.body.textContent).toContain("Each holding's latest session");
    expect(document.body.textContent).not.toMatch(/Wednesday|Thursday/);
  });

  // The row Production stores: the scanner keeps no day change, so it holds a placeholder 0 marked as not read.
  it('never draws a stored scan row with no day change as a flat day, and draws it once live prices have read the move', () => {
    const row = (symbol: string, over: object) => ({ ...demoDashboardData.signals[0]!, symbol, sample: false, priceDay: '2026-12-23', priceFinal: true, ...over });
    // What Production returns for a stored scan row: the scanner stores no day change, so it is not a number (lib/data.ts).
    const stored = { priceChange1d: Number.NaN };
    const held = [holding('NVDA', 1020, null, { scanned: true }), holding('CBA.AX', 1010, 1)];
    render(<SimpleMoved data={account(held, { signals: [row('NVDA', stored)] as DashboardData['signals'] })} />);
    expect(bars()).toEqual(['CBA.AX+A$10']);
    expect(document.body.textContent).toContain('NVDA: no move read.');
    cleanup();
    render(<SimpleMoved data={account(held, { signals: [row('NVDA', { priceChange1d: 2 })] as DashboardData['signals'] })} />);
    expect(bars()).toEqual(['NVDA+A$40', 'CBA.AX+A$10']);
    expect(document.body.textContent).not.toContain('no move read');
  });

  it('draws nothing with no holdings, one holding, no move read, or an account that could not be read', () => {
    for (const data of [account([]), account([holding('NVDA', 1020, 2)]), account([holding('NVDA', 1020, null), holding('AMD', 500, null)]), account(book(), { unavailable: true })]) {
      const { container, unmount } = render(<SimpleMoved data={data} />);
      expect(container.innerHTML).toBe('');
      unmount();
    }
  });
});

describe("what moved, from this device's own holdings", () => {
  const solo: DashboardData = { ...demoDashboardData, mode: 'solo', signals: [], portfolio: [], watchlist: [], unavailable: false, fx: null };
  const priced = (price: number, changePercent: number) => ({ price, changePercent, currency: 'USD', asOf: '2026-12-23T21:00:00Z', splitsRead: 'ok' as const });

  it('holds its place in grey while the prices are read, then draws them, and agrees with the card above', async () => {
    onDevice = ['NVDA', 'MSFT'];
    const { container, rerender } = render(<SimpleMoved data={solo} />);
    await waitFor(() => expect(screen.getByRole('heading', { name: TITLE })).toBeTruthy());
    expect(container.querySelectorAll('[data-skeleton]')).toHaveLength(2);
    expect(container.querySelector('[aria-busy="true"]')).not.toBeNull();
    expect(container.textContent).not.toMatch(/\$/);

    quotes = { NVDA: priced(180, 2), MSFT: priced(400, -2) };
    rerender(<><SimpleMoved data={solo} /><SimpleBook data={solo} /></>);
    await waitFor(() => expect(container.querySelector('[data-skeleton]')).toBeNull());
    expect(bars()).toEqual(['NVDA+$35', 'MSFT-$82']);
    // $35.29 up and $81.63 down is the first card's $46 down.
    expect(container.textContent).toContain('-$46 (-0.79%)');
  });

  it('draws nothing at all for a first visit with nothing added', async () => {
    const { container } = render(<><SimpleMoved data={solo} /><SimpleBook data={solo} /></>);
    await waitFor(() => expect(container.textContent).toContain('Nothing added yet'));
    expect(container.textContent).not.toContain(TITLE);
  });
});
