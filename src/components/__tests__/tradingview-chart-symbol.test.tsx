// @vitest-environment jsdom
/** The chart draws the placed TradingView symbol or says it has none; both headings say delayed. */
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { TradingViewChart } from '@/components/TradingViewChart';

afterEach(cleanup);

describe('TradingViewChart symbol', () => {
  it('draws no embed and says so for a name that cannot be placed', () => {
    for (const compact of [true, false]) {
      render(<TradingViewChart symbol="ZZZ" exchange="XYZ" compact={compact} />);
      expect(screen.getByText('No live chart for this name here.')).toBeTruthy();
      expect(document.querySelector('.tradingview-widget-container')).toBeNull();
      cleanup();
    }
  });

  it('no exchange and no suffix draws nothing, not NASDAQ', () => {
    render(<TradingViewChart symbol="AAPL" />);
    expect(screen.getByText('No live chart for this name here.')).toBeTruthy();
  });

  it('names the placed symbol, and an ASX name is ASX:BHP', () => {
    render(<TradingViewChart symbol="BHP.AX" exchange="ASX" compact />);
    expect(screen.getByText(/ASX:BHP/)).toBeTruthy();
    expect(screen.queryByText(/NASDAQ:BHP/)).toBeNull();
  });

  it('the small and the full heading both say delayed, and neither says live', () => {
    render(<TradingViewChart symbol="AAPL" exchange="NASDAQ" compact />);
    expect(document.body.textContent).toMatch(/delayed/);
    expect(document.body.textContent).not.toMatch(/\blive\b/i);
    cleanup();
    render(<TradingViewChart symbol="AAPL" exchange="NASDAQ" />);
    expect(document.body.textContent).toMatch(/delayed market data/);
    expect(document.body.textContent).not.toMatch(/\blive\b/i);
  });

  it('an inactive name draws no chart', () => {
    render(<TradingViewChart symbol="ANSS" exchange="NASDAQ" active={false} />);
    expect(screen.getByText('No live chart for this name here.')).toBeTruthy();
  });
});
