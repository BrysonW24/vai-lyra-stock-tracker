// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { SimpleNeedsYou } from '@/components/simple/SimpleNeedsYou';
import { HOME_WIDGETS } from '@/lib/command-layout';
import { buildLocalPortfolioHoldings, buildLocalWatchlistRows } from '@/lib/local-dashboard';
import type { SignalRow } from '@/types/scanner';

const NOW = '2026-12-07T06:00:00Z';
const signal = (symbol: string, close: number) =>
  ({ symbol, close, priceChange1d: 0, lastUpdated: '2026-12-05T05:00:00Z', status: 'no_signal', score: 50, scoreDelta: 0, rsi: 50, companyName: symbol }) as SignalRow;

function props(over: { bought?: number; level?: number } = {}) {
  const signals = [signal('NVDA', 100), signal('AMD', 100)];
  const holdings = buildLocalPortfolioHoldings(
    ['NVDA', 'AMD'].map((symbol) => ({ symbol, quantity: 1, averageBuyPrice: over.bought ?? 100 })) as never,
    signals,
  );
  const watchlist = over.level ? buildLocalWatchlistRows([{ symbol: 'NVDA', targetBuyPrice: over.level }] as never, signals) : [];
  // A Solo level is only compared once its split history has been read.
  watchlist.forEach((row) => { row.levelUnchecked = false; });
  return { mode: 'solo' as const, holdings, watchlist, watchedSymbols: watchlist.map((w) => w.symbol), signals, maxPositionPct: 60, nowIso: NOW };
}

describe('Needs you on Home', () => {
  it('is on by default', () => {
    expect(HOME_WIDGETS['needs-you'].on).toBe(true);
  });

  it('takes no room when nothing is reached and nothing is left out', () => {
    const { container } = render(<SimpleNeedsYou {...props()} />);
    expect(container.textContent).toBe('');
  });

  it('takes no room before the device book has been read, or with no names', () => {
    expect(render(<SimpleNeedsYou {...props()} reading />).container.textContent).toBe('');
    expect(render(<SimpleNeedsYou {...props()} holdings={[]} watchlist={[]} watchedSymbols={[]} />).container.textContent).toBe('');
  });

  it('names a holding past the loss line and links to it', () => {
    render(<SimpleNeedsYou {...props({ bought: 200 })} />);
    expect(screen.getAllByText(/against cost, past the/).length).toBe(2);
    expect(screen.getAllByRole('link', { name: /NVDA/ }).some((a) => a.getAttribute('href') === '/tickers/NVDA')).toBe(true);
  });

  it('names a price level that was reached', () => {
    render(<SimpleNeedsYou {...props({ level: 150 })} />);
    expect(screen.getByText(/at or below the .* level you set/)).toBeTruthy();
  });

  it('shows the closest saved level and the leftover note, never a claim that nothing is wrong', () => {
    render(<SimpleNeedsYou {...props({ level: 80 })} />);
    expect(screen.getByText(/Closest saved level: NVDA is/)).toBeTruthy();
  });

  it('says what the figures leave out in one quiet line', () => {
    const p = props();
    p.nowIso = '2026-12-30T06:00:00Z';
    render(<SimpleNeedsYou {...p} />);
    expect(screen.getByText(/older than/)).toBeTruthy();
  });

  it('says so when the book could not be read, never "nothing"', () => {
    render(<SimpleNeedsYou {...props()} unavailable />);
    expect(screen.getByText('Your book did not load.')).toBeTruthy();
  });

  describe('while the split read for a holding is late, failed or unclear', () => {
    // One holding is 100% of the book, so once its figures settle it is over the default 20% limit.
    const book = (quote: Record<string, unknown>) => {
      const signals = [signal('NVDA', 100)];
      const holdings = buildLocalPortfolioHoldings(
        [{ symbol: 'NVDA', quantity: 1, averageBuyPrice: 100 }] as never,
        signals,
        { NVDA: { price: 100, currency: 'USD', ...quote } } as never,
        { awaitSplits: true },
      );
      return { mode: 'solo' as const, holdings, watchlist: [], watchedSymbols: [], signals, maxPositionPct: null, nowIso: NOW };
    };

    it('says it is still checking, and states neither a limit nor "Nothing reached", before the split read arrives', () => {
      const { container } = render(<SimpleNeedsYou {...book({})} />);
      expect(screen.getByText('Still checking')).toBeTruthy();
      expect(container.textContent).not.toMatch(/above (your|the default)/);
      expect(container.textContent).not.toContain('Nothing reached');
    });

    it('states the limit once the split read has arrived and the figures settled', () => {
      render(<SimpleNeedsYou {...book({ splitsRead: 'ok' })} />);
      expect(screen.getByText(/NVDA is 100% of your holdings, above the default 20% limit/)).toBeTruthy();
    });

    it('says the limit check left the holding out when the split read failed, not "Nothing reached"', () => {
      const { container } = render(<SimpleNeedsYou {...book({ splitsRead: 'failed' })} />);
      expect(screen.getByText(/left out NVDA: its split history could not be read/)).toBeTruthy();
      expect(container.textContent).not.toContain('Nothing reached');
      expect(container.textContent).not.toMatch(/above (your|the default)/);
    });

    it('says the limit check left the holding out when its share count is unclear after a split', () => {
      const { container } = render(
        <SimpleNeedsYou {...book({ splitsRead: 'ok', split: { state: 'unknown', factor: 4, splits: [] } })} />,
      );
      expect(screen.getByText('The size limit and loss line left out NVDA')).toBeTruthy();
      // The split sentence itself belongs to Your book, so it is not said again here.
      expect(container.textContent).not.toMatch(/share count unclear/i);
      expect(container.textContent).not.toContain('Nothing reached');
    });

    it('gives the same answer on a re-render with the same data once settled', () => {
      const first = render(<SimpleNeedsYou {...book({ splitsRead: 'ok' })} />).container.textContent;
      const again = render(<SimpleNeedsYou {...book({ splitsRead: 'ok' })} />).container.textContent;
      expect(again).toBe(first);
    });
  });
});
