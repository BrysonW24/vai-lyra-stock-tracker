// @vitest-environment jsdom
/**
 * "What moved your portfolio" on Home (home-v3.html, approved 24 Dec 2026): one bar a holding, in money.
 * The bars add up to the change on the card above, a move that was not read is said and never drawn as nothing,
 * every figure has its source and its day, and the card has the same room in every state.
 */
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { bookDayChange, bookPartMove } from '@/components/simple/SimpleBook';
import { MOVED_ROWS, SimpleMoved } from '@/components/simple/SimpleMoved';
import { barsThatFit, holdingMoves, leftOutLine } from '@/components/simple/holding-moves';
import { demoDashboardData } from '@/lib/demo-data';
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

const TITLE = 'What moved your portfolio';
const holding = (symbol: string, marketValue: number, dayChangePct: number | null, over: Partial<PortfolioHolding> = {}): PortfolioHolding =>
  ({ ...demoDashboardData.portfolio[0]!, id: symbol, symbol, quantity: 10, currentPrice: marketValue / 10, marketValue, scanned: false, currency: symbol.endsWith('.AX') ? 'AUD' : 'USD', dayChangePct, priceSessionDate: '2026-12-23', ...over });
const account = (portfolio: PortfolioHolding[], over: Partial<DashboardData> = {}): DashboardData =>
  ({ ...demoDashboardData, mode: 'supabase', generatedFrom: 'supabase', signals: [], watchlist: [], unavailable: false, baseCurrency: 'AUD', fx: { asOf: '23 Dec', usdPer: { AUD: 0.5 } }, portfolio, ...over });
const solo = (over: Partial<DashboardData> = {}): DashboardData =>
  ({ ...demoDashboardData, mode: 'solo', generatedFrom: 'demo', signals: [], watchlist: [], portfolio: [], unavailable: false, baseCurrency: null, fx: null, ...over });
/** Every bar as a reader sees it: the name, then the figure. */
const bars = () => within(screen.getByRole('list')).getAllByRole('listitem').map((row) => row.textContent);
const day = () => document.querySelector('[data-moved-day]')?.textContent;
const foot = () => [...document.querySelectorAll('[data-moved-foot] p')].map((line) => line.textContent);
/** The classes that give the card its room: the same in every state, or the card would move what is under it. */
const room = () => [document.querySelector('[data-moved-rows]')?.className, document.querySelector('[data-moved-foot]')?.className, document.querySelectorAll('[data-moved-day]').length];

beforeEach(() => {
  onDevice = [];
  quotes = {};
});
afterEach(cleanup);

describe('what moved your portfolio, on Home', () => {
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
    expect(bars()).toEqual(['NVDA+US$20', 'CBA.AX+US$5', 'BHP.AX-US$15']);
  });

  it('says where the prices are from and, when a rate was used, its day, the bank and that Lyra worked it out', () => {
    render(<SimpleMoved data={account(book())} />);
    expect(foot()).toEqual(['Prices: Yahoo Finance', 'Rate of 23 Dec: European Central Bank', 'Worked out by Lyra from euro rates']);
    // With someone left out too, all four lines are there: the foot has room for four.
    cleanup();
    render(<SimpleMoved data={account([...book(), holding('TSLA', 500, null)])} />);
    expect(foot()).toEqual(['Prices: Yahoo Finance', 'Rate of 23 Dec: European Central Bank', 'Worked out by Lyra from euro rates', 'TSLA: no move read']);
    expect(document.querySelector('[data-moved-foot]')?.className).toContain('h-[64px]');
    // Only the day the rate was read is known: the line says so.
    cleanup();
    render(<SimpleMoved data={account(book(), { fx: { asOf: 'read 10 Dec', usdPer: { AUD: 0.5 } } })} />);
    expect(foot()[1]).toBe('Rate read 10 Dec: European Central Bank');
    cleanup();
    // Every holding in the total's own currency: no rate was used, so none is named.
    render(<SimpleMoved data={account([holding('BHP.AX', 970, -3), holding('CBA.AX', 1010, 1)])} />);
    expect(foot()).toEqual(['Prices: Yahoo Finance']);
    cleanup();
    // A close that names its own source is credited to it.
    render(<SimpleMoved data={account([holding('BHP.AX', 970, -3, { priceSource: 'ASX' }), holding('CBA.AX', 1010, 1)])} />);
    expect(foot()[0]).toBe('Prices: Yahoo Finance and ASX');
  });

  it('names the day on the line under the title: the session when all share it, else that each has its own', () => {
    // Thursday 24 Dec 2026 in Sydney: every price here is from Wednesday 23 Dec.
    const now = new Date('2026-12-24T02:00:00Z');
    render(<SimpleMoved now={now} data={account(book())} />);
    expect(day()).toBe('On Wednesday');
    cleanup();
    render(<SimpleMoved now={now} data={account([holding('BHP.AX', 970, -3, { priceSessionDate: '2026-12-22' }), holding('NVDA', 1020, 2)])} />);
    expect(day()).toBe("Each holding's latest session");
  });

  it('leaves a holding with no move out of the bars and says why, never drawing it as unmoved', () => {
    const data = account([...book(), holding('TSLA', 500, null)]);
    render(<SimpleMoved data={data} />);
    expect(bars()).toEqual(['NVDA+A$40', 'CBA.AX+A$10', 'BHP.AX-A$30']);
    expect(foot().at(-1)).toBe('TSLA: no move read');
    // The bars are then the part of the book that was read, as the first card says it.
    const total = bookOf(data);
    const { moves } = holdingMoves(data, data.portfolio, {}, total);
    expect(moves.reduce((sum, move) => sum + move.money, 0)).toBeCloseTo(bookPartMove(data, data.portfolio, {}, total.currency)!.money, 6);
  });

  it('says so in words when no holding has a move, in the same room', () => {
    render(<SimpleMoved data={account(book())} />);
    const drawn = room();
    cleanup();
    render(<SimpleMoved data={account([holding('NVDA', 1020, null), holding('BHP.AX', 970, null)])} />);
    expect(screen.queryByRole('list')).toBeNull();
    expect(screen.getByText('No move was read for your holdings.')).toBeTruthy();
    expect(foot()).toEqual(['NVDA, BHP.AX: no move read']);
    expect(room()).toEqual(drawn);
  });

  it('keeps to its rows: a book of more names than rows has its largest moves and one bar for the rest', () => {
    const many = [holding('AAA', 1000, 5), holding('BBB', 1000, -4), holding('CCC', 1000, 3), holding('DDD', 1000, 2), holding('EEE', 1000, 1), holding('FFF', 1000, -1), holding('GGG', 1000, 0.5)];
    const data = account(many, { baseCurrency: 'USD', fx: null });
    render(<SimpleMoved data={data} />);
    expect(bars()).toHaveLength(MOVED_ROWS);
    expect(bars().at(-1)).toMatch(/^3 others/);
    // The bars still add up to the whole change.
    const total = bookOf(data);
    const { moves } = holdingMoves(data, many, {}, total);
    const { own, rest } = barsThatFit(moves, MOVED_ROWS);
    expect(own.reduce((sum, move) => sum + move.money, 0) + rest!.money).toBeCloseTo(bookDayChange(data, many, {}, total)!.money, 6);
  });

  it('draws one holding as its one bar, in the same room', () => {
    render(<SimpleMoved data={account([holding('CBA.AX', 1010, 1)])} />);
    expect(bars()).toEqual(['CBA.AX+A$10']);
  });

  it('is not drawn for an account that owns nothing, nor when the portfolio did not load', () => {
    const { container } = render(<SimpleMoved data={account([])} />);
    expect(container.innerHTML).toBe('');
    cleanup();
    expect(render(<SimpleMoved data={account(book(), { unavailable: true })} />).container.innerHTML).toBe('');
  });

  it('never draws a sample book as the reader\'s own', () => {
    // Not an account's read, and nothing kept in this browser: the page's own example holdings are not theirs.
    const { container } = render(<SimpleMoved data={{ ...account(book()), mode: 'demo', generatedFrom: 'demo' }} />);
    expect(container.querySelector('[role="list"]')).toBeNull();
    expect(container.textContent).not.toContain('NVDA');
  });
});

describe('what moved your portfolio, where only this browser knows what is owned', () => {
  it('has its room while the prices are read, then the bars in the same room', async () => {
    onDevice = ['NVDA', 'AMD'];
    const { rerender } = render(<SimpleMoved data={solo()} />);
    await waitFor(() => expect(day()).toBe('Reading prices'));
    expect(document.querySelectorAll('[data-skeleton]')).toHaveLength(MOVED_ROWS);
    const waiting = room();
    quotes = {
      NVDA: { price: 110, changePercent: 10, currency: 'USD', sessionDate: '2026-12-23', splitsRead: 'ok' },
      AMD: { price: 90, changePercent: -10, currency: 'USD', sessionDate: '2026-12-23', splitsRead: 'ok' },
    };
    rerender(<SimpleMoved data={solo()} />);
    await waitFor(() => expect(bars()).toEqual(['NVDA+US$100', 'AMD-US$100']));
    expect(room()).toEqual(waiting);
    expect(foot()).toEqual(['Prices: Yahoo Finance']);
  });

  it('is gone once this browser is read and owns nothing', async () => {
    const { container } = render(<SimpleMoved data={solo()} />);
    await waitFor(() => expect(container.innerHTML).toBe(''));
  });
});

describe('what the card will not overstate', () => {
  it('says "in another currency", not "no exchange rate", when a rate is known but no currency was chosen for the total', () => {
    // An account with no currency saved: the total converts nothing, so BHP.AX is outside it though its rate is known.
    render(<SimpleMoved data={account([holding('NVDA', 1020, 2), holding('BHP.AX', 970, -3)], { baseCurrency: null })} />);
    expect(bars()).toEqual(['NVDA+US$20']);
    expect(foot().at(-1)).toBe('BHP.AX: in another currency');
    cleanup();
    // The rate itself is missing: that is what "no exchange rate" is kept for.
    render(<SimpleMoved data={account([holding('BHP.AX', 970, -3), holding('NVDA', 1020, 2)], { fx: { asOf: '23 Dec', usdPer: {} } })} />);
    expect(foot().at(-1)).toBe('NVDA: no exchange rate');
  });

  it('draws a holding whose splits were not checked in grey, and says so', () => {
    render(<SimpleMoved data={account([holding('NVDA', 1020, -50, { splitCheck: 'failed' }), holding('CBA.AX', 1010, 1)])} />);
    expect(bars()).toEqual(['CBA.AX+A$10', 'NVDA-A$2,040']);
    const row = (name: string) => screen.getByText(name).closest('li')!;
    expect(row('NVDA').querySelector('[data-bar]')?.getAttribute('data-bar')).toBe('plain');
    expect(row('NVDA').innerHTML).not.toMatch(/negative|positive/);
    expect(row('CBA.AX').querySelector('[data-bar]')?.getAttribute('data-bar')).toBe('up');
    expect(foot().at(-1)).toBe('NVDA: splits not checked');
  });

  // Seven holdings in one currency, so three of them share the last bar.
  const seven = (unchecked: (symbol: string) => boolean) =>
    [['AAA', 5], ['BBB', -4], ['CCC', 3], ['DDD', 2], ['EEE', 1], ['FFF', -1], ['ZZZ', -0.8]].map(([symbol, pct]) =>
      holding(symbol as string, 1000, pct as number, unchecked(symbol as string) ? { splitCheck: 'failed' } : {}));
  const kinds = () => [...document.querySelectorAll('li')].map((row) => row.querySelector('[data-bar]')?.getAttribute('data-bar'));

  it('draws the bar for the others in grey too when every share count is unchecked', () => {
    render(<SimpleMoved data={account(seven(() => true), { baseCurrency: 'USD', fx: null })} />);
    expect(bars().at(-1)).toMatch(/^3 others/);
    expect(kinds()).toEqual(['plain', 'plain', 'plain', 'plain', 'plain']);
    expect(screen.getByRole('list').innerHTML).not.toMatch(/negative|positive/);
    expect(foot().at(-1)).toBe('Splits not checked for 7 holdings');
  });

  it('draws the bar for the others in grey when one of the names in it is unchecked', () => {
    render(<SimpleMoved data={account(seven((symbol) => symbol === 'ZZZ'), { baseCurrency: 'USD', fx: null })} />);
    expect(bars().at(-1)).toMatch(/^3 others/);
    expect(kinds()).toEqual(['up', 'up', 'up', 'down', 'plain']);
    expect(foot().at(-1)).toBe('ZZZ: splits not checked');
  });

  it('gives a move that prints as nought no red or green', () => {
    // A fall of 30 cents prints as A$0.
    render(<SimpleMoved data={account([holding('BHP.AX', 999.7, -0.03), holding('CBA.AX', 1010, 1)])} />);
    expect(bars()).toEqual(['CBA.AX+A$10', 'BHP.AXA$0']);
    expect(screen.getByText('BHP.AX').closest('li')!.innerHTML).not.toMatch(/negative|positive/);
  });
});

describe('who has no bar, on one line', () => {
  it('names one or two holdings with one reason, and counts the rest by reason', () => {
    expect(leftOutLine([])).toBeNull();
    expect(leftOutLine([{ symbol: 'TSLA', reason: 'price' }])).toBe('TSLA: no price');
    expect(leftOutLine([{ symbol: 'TSLA', reason: 'move' }, { symbol: 'BHP.AX', reason: 'move' }])).toBe('TSLA, BHP.AX: no move read');
    expect(leftOutLine([{ symbol: 'A', reason: 'move' }, { symbol: 'B', reason: 'move' }, { symbol: 'C', reason: 'move' }, { symbol: 'D', reason: 'split' }])).toBe('No bar for 4: 3 no move, 1 split unclear');
    expect(leftOutLine([{ symbol: 'A', reason: 'move' }, { symbol: 'B', reason: 'price' }, { symbol: 'C', reason: 'rate' }])).toBe('No bar for 3: Portfolio names each');
    expect(leftOutLine([], ['NVDA'])).toBe('NVDA: splits not checked');
    expect(leftOutLine([], ['A', 'B', 'C'])).toBe('Splits not checked for 3 holdings');
    // Two reasons whose counts would not fit one line at 320.
    const many = (reason: 'split' | 'currency' | 'move', count: number) => Array.from({ length: count }, (_, place) => ({ symbol: `${reason}${place}`, reason }));
    expect(leftOutLine([...many('split', 14), ...many('currency', 14)])).toBe('No bar for 28: Portfolio names each');
    expect(leftOutLine([...many('move', 14), ...many('split', 14)])).toBe('No bar for 28: 14 no move, 14 split unclear');
    // 44 letters fill the line to the pixel at 320, so they fall back too.
    expect(leftOutLine([...many('move', 14), ...many('currency', 14)])).toBe('No bar for 28: Portfolio names each');
    expect(leftOutLine([{ symbol: 'TSLA', reason: 'price' }], ['NVDA'])).toBe('No bar or a grey bar: Portfolio names each');
  });
});
