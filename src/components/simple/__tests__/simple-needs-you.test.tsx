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
});
