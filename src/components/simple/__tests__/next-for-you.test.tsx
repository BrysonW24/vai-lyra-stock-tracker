// @vitest-environment jsdom
/**
 * "Next for you" on Home (ask-next-steps-v3.html). The rules have their own tests (lib/next-rows); here is what the
 * card draws, what "Not now" does, and that nothing is claimed about figures that were not read.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import type { ComponentProps } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextForYou } from '@/components/simple/NextForYou';
import type { CalendarEvent } from '@/lib/calendar';
import { HOME_WIDGETS } from '@/lib/command-layout';
import { buildLocalPortfolioHoldings, buildLocalWatchlistRows } from '@/lib/local-dashboard';
import { marksIn, NEXT_AWAY_COOKIE } from '@/lib/next-away';
import type { SignalRow } from '@/types/scanner';

type Props = ComponentProps<typeof NextForYou>;
/** 5pm in Sydney. */
const NOW = '2026-12-07T06:00:00Z';
const OTHER = { id: 'zzz', date: '2026-12-10', type: 'earnings', ticker: 'ZZZ', title: 'ZZZ results', importance: 'medium' } as CalendarEvent;
const signal = (symbol: string, close: number) =>
  ({ symbol, close, priceChange1d: 0, lastUpdated: '2026-12-05T05:00:00Z', status: 'no_signal', score: 50, scoreDelta: 0, rsi: 50, companyName: symbol }) as SignalRow;

/** An account with everything read: two holdings at half each under a limit of 60%, a level saved on both. */
function props(over: Partial<Props> & { bought?: number; level?: number } = {}): Props {
  const { bought = 100, level = 50, ...rest } = over;
  const signals = [signal('NVDA', 100), signal('AMD', 100)];
  const holdings = buildLocalPortfolioHoldings(['NVDA', 'AMD'].map((symbol) => ({ symbol, quantity: 1, averageBuyPrice: bought })) as never, signals);
  const watchlist = buildLocalWatchlistRows([{ symbol: 'NVDA', targetBuyPrice: level }, { symbol: 'AMD', targetBuyPrice: 50 }] as never, signals);
  watchlist.forEach((row) => { row.levelUnchecked = false; });
  return {
    place: 'account', mode: 'supabase', reader: 'one', away: [], nowIso: NOW, holdings, watchlist, watchedSymbols: ['NVDA', 'AMD'], signals,
    maxPositionPct: 60, events: [OTHER], calendarSource: 'live', account: { telegramConnected: true, setupDone: true, failedMessage: 'none' }, ...rest,
  };
}
const facts = () => screen.queryAllByRole('listitem').map((row) => row.querySelector('b')?.textContent);

beforeEach(() => window.sessionStorage.clear());
afterEach(() => {
  cleanup();
  document.cookie = `${NEXT_AWAY_COOKIE}=; path=/; max-age=0`;
});

describe('Next for you on Home', () => {
  it('is on by default, in the place Needs you had, so a saved layout keeps it', () => {
    expect(HOME_WIDGETS['needs-you']).toMatchObject({ on: true, label: 'Next for you' });
  });

  it('says all is quiet, what was checked and when, only when everything was read', () => {
    const { container, rerender } = render(<NextForYou {...props()} />);
    expect(screen.getByText('Nothing needs you today')).toBeTruthy();
    expect(container.textContent).toContain('Lyra checked your holdings, your watchlist, the calendar, your limits, your messages, your Telegram connection and your setup answers at 5pm.');
    rerender(<NextForYou {...props({ calendarUnavailable: true })} />);
    expect(screen.queryByText('Nothing needs you today')).toBeNull();
    expect(screen.getByText('Lyra could not read the calendar just now.')).toBeTruthy();
  });

  it('gives a level that was reached its price and day, and one place to open', () => {
    render(<NextForYou {...props({ level: 150 })} />);
    expect(facts()).toEqual([expect.stringMatching(/^NVDA is at or below your .*150\.00 level$/)]);
    expect(screen.getByRole('link', { name: 'Open NVDA' }).getAttribute('href')).toBe('/tickers/NVDA');
    expect(screen.getByText('Facts Lyra holds about you today')).toBeTruthy();
  });

  it('shows three at most and says how many are left', () => {
    render(<NextForYou {...props({ bought: 200, level: 150, account: { telegramConnected: true, setupDone: true, failedMessage: { id: 'm1', at: NOW } } })} />);
    expect(facts()).toHaveLength(3);
    expect(facts()[0]).toBe('A message to you failed');
    expect(screen.getByText('1 more after these.')).toBeTruthy();
  });

  it('Not now takes that row away, brings the next one, and the next visit is sent without it', () => {
    const given = props({ bought: 200, level: 150 });
    render(<NextForYou {...given} />);
    expect(facts()).toHaveLength(3);
    fireEvent.click(screen.getByRole('button', { name: /^Not now: NVDA is at or below/ }));
    expect(facts()).toHaveLength(2);
    expect(document.activeElement?.hasAttribute('data-next-for-you')).toBe(true);
    // Kept as a mark: no name and no figure is in the cookie.
    const kept = document.cookie.match(new RegExp(`${NEXT_AWAY_COOKIE}=([^;]*)`))?.[1];
    expect(marksIn(kept)).toHaveLength(1);
    expect(kept).not.toMatch(/NVDA|150/i);
    expect(renderToString(<NextForYou {...given} away={marksIn(kept)} />)).not.toContain('at or below');
    // A second account on this browser still has its own.
    expect(renderToString(<NextForYou {...given} reader="two" away={marksIn(kept)} />)).toContain('at or below');
  });

  it('with every row put away it says so, and never that nothing needs them', () => {
    render(<NextForYou {...props({ level: 150 })} />);
    fireEvent.click(screen.getByRole('button', { name: /^Not now/ }));
    expect(facts()).toHaveLength(0);
    expect(screen.getByText('1 row put away on this device.')).toBeTruthy();
    expect(screen.queryByText('Nothing needs you today')).toBeNull();
  });

  it('writes what was put away again at each visit, since Safari drops a page\'s own cookie after seven days', () => {
    document.cookie = `${NEXT_AWAY_COOKIE}=abc.def; path=/`;
    const written = vi.spyOn(document, 'cookie', 'set');
    render(<NextForYou {...props({ away: ['abc', 'def'] })} />);
    expect(written).toHaveBeenCalledWith(expect.stringMatching(new RegExp(`^${NEXT_AWAY_COOKIE}=abc\\.def; .*max-age=31536000`)));
    written.mockRestore();
    // With nothing put away, no cookie is made.
    document.cookie = `${NEXT_AWAY_COOKIE}=; path=/; max-age=0`;
    cleanup();
    render(<NextForYou {...props()} />);
    expect(document.cookie).not.toContain(NEXT_AWAY_COOKIE);
  });

  it('leaves to the rest of Home what Home already asks for, and does not then say all is quiet', () => {
    const { container } = render(<NextForYou {...props({ holdings: [], watchlist: [], watchedSymbols: [], account: { telegramConnected: false, setupDone: false, failedMessage: 'none' } })} />);
    expect(container.textContent).toBe('');
  });

  it('on the sample gives one step, to load a file, and says nothing of the sample names', () => {
    const { container } = render(<NextForYou {...props({ place: 'sample', bought: 200, level: 150 })} />);
    expect(facts()).toEqual(['This is a sample portfolio']);
    expect(screen.getByRole('link', { name: 'Load your file' }).getAttribute('href')).toBe('/portfolio#import');
    expect(container.textContent).not.toMatch(/NVDA|AMD/);
  });

  it('hands the trade check its name, and keeps that name out of the address', () => {
    // Bought twelve months ago less thirteen days: the row that opens the trade check on a sale.
    const given = props();
    render(<NextForYou {...given} holdings={given.holdings.map((holding) => ({ ...holding, purchaseDate: '2025-12-20' }))} />);
    const link = screen.getAllByRole('link', { name: 'Open the trade check' })[0]!;
    expect(link.getAttribute('href')).not.toMatch(/NVDA|AMD/);
    link.addEventListener('click', (event) => event.preventDefault());
    fireEvent.click(link);
    expect(JSON.stringify(Object.values({ ...window.sessionStorage }))).toMatch(/NVDA|AMD/);
  });

  it('says so when the holdings could not be read, and draws nothing while a device is being read', () => {
    const { container, rerender } = render(<NextForYou {...props({ unavailable: true, maxPositionPct: null })} />);
    expect(screen.getByText('Your book did not load.')).toBeTruthy();
    expect(screen.queryByText('Nothing needs you today')).toBeNull();
    // A reader with a limit is told it was not checked, once.
    rerender(<NextForYou {...props({ unavailable: true })} />);
    expect(screen.getByText('Your limits were not checked.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
    expect(screen.queryByText('Your book did not load.')).toBeNull();
    rerender(<NextForYou {...props()} reading />);
    expect(container.textContent).toBe('');
  });

  describe('while the split read for a holding is late, failed or unclear', () => {
    // Three of four shares at one price are 75% of the book, so once its figures settle it is over the limit of 30% they set.
    const book = (quote: Record<string, unknown>) => {
      const signals = [signal('NVDA', 100), signal('AMD', 100)];
      const holdings = buildLocalPortfolioHoldings(
        [{ symbol: 'NVDA', quantity: 3, averageBuyPrice: 100 }, { symbol: 'AMD', quantity: 1, averageBuyPrice: 100 }] as never,
        signals,
        { NVDA: { price: 100, currency: 'USD', ...quote }, AMD: { price: 100, currency: 'USD', splitsRead: 'ok' } } as never,
        { awaitSplits: true },
      );
      return props({ place: 'solo', mode: 'solo', holdings, signals, watchlist: [], watchedSymbols: ['NVDA'], maxPositionPct: 30 });
    };

    it('says it is still checking, and states no limit', () => {
      const { container } = render(<NextForYou {...book({})} />);
      expect(container.textContent).toContain('Still checking the split history for NVDA.');
      expect(container.textContent).not.toMatch(/of your portfolio|Nothing needs you/);
    });

    it('states the limit once the figures have settled', () => {
      render(<NextForYou {...book({ splitsRead: 'ok' })} />);
      expect(screen.getByText('NVDA is 75% of your portfolio')).toBeTruthy();
    });

    it.each([
      ['the split read failed', { splitsRead: 'failed' }],
      ['the share count is unclear', { splitsRead: 'ok', split: { state: 'unknown', factor: 4, splits: [] } }],
    ])('says the checks left it out when %s, and leaves the share count itself to Your book', (_, quote) => {
      const { container } = render(<NextForYou {...book(quote)} />);
      expect(container.textContent).toContain('left out NVDA');
      expect(container.textContent).not.toMatch(/share count|of your portfolio|Nothing needs you/);
    });
  });

  it("draws a pretend trade's result as a fact Lyra holds, with nothing owned", () => {
    const testResults = [{ id: 'aaaa-1', symbol: 'NWR', days: 20 as const, day: '2026-12-04', pct: 3.1, fundPct: 1.4, fund: 'Nasdaq-100 fund' }];
    const account = { telegramConnected: true, setupDone: true, failedMessage: 'none' as const, testResults };
    const { rerender } = render(<NextForYou {...props({ holdings: [], account, saidElsewhere: new Set(['nothing-held']) })} />);
    expect(facts()).toEqual(['Your NWR test, day 20: 1.7 points ahead of the Nasdaq-100 fund']);
    expect(screen.getByText('Facts Lyra holds about you today')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Open this test' }).getAttribute('href')).toBe('/track-record/trade/aaaa-1');
    rerender(<NextForYou {...props({ account: { ...account, testResults: null } })} />);
    expect(screen.getByText('Lyra could not read your pretend trades just now.')).toBeTruthy();
  });

  it('Not now on a row of several results puts each of them away', () => {
    const result = (id: string, day: string) => ({ id, symbol: 'NWR', days: 5 as const, day, pct: 3.1, fundPct: 1.4, fund: 'Nasdaq-100 fund' });
    const [newer, older] = [result('b', '2026-12-04'), result('a', '2026-12-01')];
    const given = (...testResults: ReturnType<typeof result>[]) => props({ account: { telegramConnected: true, setupDone: true, failedMessage: 'none', testResults } });
    render(<NextForYou {...given(newer, older)} />);
    expect(facts()).toEqual(['2 results are in from your pretend trades']);
    fireEvent.click(screen.getByRole('button', { name: /^Not now/ }));
    expect(facts()).toEqual([]);
    cleanup();
    // A later visit, when only the newer one is still news.
    const away = marksIn(document.cookie.split('; ').find((part) => part.startsWith(`${NEXT_AWAY_COOKIE}=`))?.split('=')[1]);
    render(<NextForYou {...given(newer)} away={away} />);
    expect(facts()).toEqual([]);
  });
});
