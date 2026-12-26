// @vitest-environment jsdom
/**
 * "What moved your portfolio" on Home (home-v3.html, approved 24 Dec 2026): one bar a holding, in money.
 * The bars add up to the change on the card above, a move that was not read is said and never drawn as nothing,
 * every figure has its source and its day, and the card is as tall as its rows, from the wait to the figures.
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
/** The room the card says it keeps, in px. None for a card that waited for nothing. */
const kept = () => Number.parseInt(document.querySelector<HTMLElement>('[data-moved-body]')!.style.minHeight || '0', 10);
/** How tall its rows and foot are, from what is drawn: 28px a row, 4px between, 8px, then 16px a line. A browser measures the same in home-holds-still.e2e.ts. */
const held = () => {
  const rows = document.querySelectorAll('[data-moved-rows] li, [data-moved-rows] [data-skeleton]').length;
  return rows * 32 - 4 + 8 + document.querySelectorAll('[data-moved-foot] p, [data-foot-line]').length * 16;
};
const tall = () => Math.max(held(), kept());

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
    expect(bars()).toEqual(['NVDA+$20', 'CBA.AX+$5', 'BHP.AX-$15']);
  });

  it('says where the prices are from and, when a rate was used, its day, the bank and that Lyra worked it out', () => {
    render(<SimpleMoved data={account(book())} />);
    expect(foot()).toEqual(['Prices: Yahoo Finance', 'Rate of 23 Dec: European Central Bank', 'Worked out by Lyra from euro rates']);
    // With someone left out too, all four lines are there.
    cleanup();
    render(<SimpleMoved data={account([...book(), holding('TSLA', 500, null)])} />);
    expect(foot()).toEqual(['Prices: Yahoo Finance', 'Rate of 23 Dec: European Central Bank', 'Worked out by Lyra from euro rates', 'TSLA: no move read']);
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

  it('is as tall as its rows and no taller: an account waits for nothing, so no room is kept', () => {
    for (const count of [1, 2, 3]) {
      render(<SimpleMoved data={account(book().slice(0, count))} />);
      expect(bars()).toHaveLength(count);
      expect(kept()).toBe(0);
      expect(document.querySelector('[data-moved-body]')!.innerHTML).not.toMatch(/\bh-\[(156|64)px\]|overflow-hidden/);
      cleanup();
    }
  });

  it('says so in words when no holding has a move, and keeps no room for rows', () => {
    render(<SimpleMoved data={account([holding('NVDA', 1020, null), holding('BHP.AX', 970, null)])} />);
    expect(screen.queryByRole('list')).toBeNull();
    expect(screen.getByText('No move was read for your holdings.')).toBeTruthy();
    expect(foot()).toEqual(['NVDA, BHP.AX: no move read']);
    expect(kept()).toBe(0);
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

  it('draws one holding as its one bar', () => {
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
    // A grey bar for each of the two, not for the five the card can hold.
    expect(document.querySelectorAll('[data-skeleton]')).toHaveLength(2);
    const waiting = tall();
    expect(waiting).toBe(84);
    quotes = {
      NVDA: { price: 110, changePercent: 10, currency: 'USD', sessionDate: '2026-12-23', splitsRead: 'ok' },
      AMD: { price: 90, changePercent: -10, currency: 'USD', sessionDate: '2026-12-23', splitsRead: 'ok' },
    };
    rerender(<SimpleMoved data={solo()} />);
    await waitFor(() => expect(bars()).toEqual(['NVDA+$100', 'AMD-$100']));
    expect(tall()).toBe(waiting);
    expect(held(), 'nothing blank under the rows').toBe(waiting);
    expect(foot()).toEqual(['Prices: Yahoo Finance']);
  });

  const read = (symbol: string, changePercent: number | null = 1): LocalQuotes[string] => ({ price: 100, changePercent, currency: symbol.endsWith('.AX') ? 'AUD' : 'USD', sessionDate: '2026-12-23', splitsRead: 'ok' });
  /** The card while the prices are read, then with `found`: how tall it was, then is, and how much of that it fills. */
  async function waitThen(names: string[], found: LocalQuotes, data = solo()) {
    onDevice = names;
    const { rerender } = render(<SimpleMoved data={data} />);
    await waitFor(() => expect(day()).toBe('Reading prices'));
    const waiting = tall();
    quotes = found;
    rerender(<SimpleMoved data={{ ...data }} />);
    await waitFor(() => expect(day()).not.toBe('Reading prices'));
    return { waiting, tall: tall(), held: held() };
  }

  it.each([[1, 1], [3, 3], [5, 5], [7, 5]])('waits with a row for each of %i names, at most five, and is that tall with the figures', async (count, rows) => {
    const names = ['AAA', 'BBB', 'CCC', 'DDD', 'EEE', 'FFF', 'GGG'].slice(0, count);
    const seen = await waitThen(names, Object.fromEntries(names.map((name) => [name, read(name)])));
    expect(bars()).toHaveLength(rows);
    expect(seen.tall).toBe(seen.waiting);
    expect(seen.held).toBe(seen.waiting);
  });

  it('waits with the lines an exchange rate needs when the shares are in two currencies', async () => {
    const seen = await waitThen(['NVDA', 'BHP.AX'], { NVDA: read('NVDA'), 'BHP.AX': read('BHP.AX') }, solo({ baseCurrency: 'AUD', fx: { asOf: '23 Dec', usdPer: { AUD: 0.5 } } }));
    expect(bars()).toHaveLength(2);
    expect(foot()).toHaveLength(3);
    expect(seen).toEqual({ waiting: 116, tall: 116, held: 116 });
  });

  it('does not get shorter under a finger when one of the names has no move', async () => {
    const seen = await waitThen(['NVDA', 'AMD', 'TSLA'], { NVDA: read('NVDA'), AMD: read('AMD'), TSLA: read('TSLA', null) });
    expect(bars()).toHaveLength(2);
    expect(foot().at(-1)).toBe('TSLA: no move read');
    expect(seen.tall).toBe(seen.waiting);
  });

  it.each([
    ['one of seven has no move', 7, { GGG: read('GGG', null) }, 'GGG: no move read', /^3 others/],
    ['one of six has no move', 6, { FFF: read('FFF', null) }, 'FFF: no move read', /^2 others/],
    ['the splits of one of seven were not checked', 7, { GGG: { ...read('GGG'), splitsRead: 'failed' as const } }, 'GGG: splits not checked', /^4 others/],
  ])('does not grow when %s: the line that says so takes the last row\'s room', async (_, count, over, says, last) => {
    const names = ['AAA', 'BBB', 'CCC', 'DDD', 'EEE', 'FFF', 'GGG'].slice(0, count);
    const seen = await waitThen(names, { ...Object.fromEntries(names.map((name) => [name, read(name)])), ...over });
    expect(foot().at(-1)).toBe(says);
    expect(bars()).toHaveLength(MOVED_ROWS - 1);
    expect(bars().at(-1)).toMatch(last);
    expect(seen.waiting).toBe(180);
    expect(seen.tall).toBe(seen.waiting);
  });

  it('is as short as what it says when no move could be read', async () => {
    await waitThen(['NVDA', 'AMD', 'TSLA'], { NVDA: read('NVDA', null), AMD: read('AMD', null), TSLA: read('TSLA', null) });
    expect(screen.getByText('No move was read for your holdings.')).toBeTruthy();
    expect(kept()).toBe(0);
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
    expect(bars()).toEqual(['NVDA+$20']);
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
