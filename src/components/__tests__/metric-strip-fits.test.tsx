// @vitest-environment jsdom
/**
 * A phone tile is a third of the screen. jsdom draws nothing, so this guards the classes that were
 * measured at 360 and 375: no cut-off below `sm`, a smaller size for a long amount, and a box as tall
 * as its tallest face.
 */
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { MetricStrip } from '@/components/MetricStrip';
import type { DashboardData, PortfolioHolding } from '@/types/scanner';

const holding = { symbol: 'GOOGL', quantity: 750, averagePrice: 36, currentPrice: 185.08, marketValue: 138810, unrealisedPnl: 111810, unrealisedPnlPercent: 414.1, portfolioWeight: 100 } as PortfolioHolding;
const data = { mode: 'supabase', portfolio: [holding], signals: [], watchlist: [], latestRun: { timeframe: '1h', finishedAt: '2026-12-07T09:00:00Z' } } as unknown as DashboardData;

afterEach(cleanup);

const faces = () => render(<MetricStrip data={data} />).container;

describe('summary tiles on a phone', () => {
  it('cuts nothing off below sm', () => {
    const text = [...faces().querySelectorAll('[data-tile-key] p')];
    expect(text.length).toBeGreaterThan(10);
    expect(text.filter((p) => p.classList.contains('truncate'))).toEqual([]);
  });

  it('steps a long amount down and leaves a short one alone', () => {
    const shown = [...faces().querySelectorAll('[data-tile-key="portfolio"] p')];
    const classes = (words: string) => shown.find((p) => p.textContent === words)!.className;
    expect(classes('$138,810.00')).toContain('text-[0.8rem] sm:text-sm');
    expect(classes('GOOGL')).not.toContain('text-[0.8rem] sm:text-sm');
  });

  it('is as tall as its tallest face', () => {
    const tile = faces().querySelector('[data-tile-key="portfolio"]')!;
    expect(tile.querySelectorAll('[class*="[grid-area:1/1]"]')).toHaveLength(3);
    expect(tile.querySelector('.invisible')).toBeNull();
  });
});
