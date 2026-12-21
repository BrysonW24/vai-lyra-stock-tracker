// @vitest-environment jsdom
/** No scheduled sync is promised, an empty wire carries no sample badge, and weights never mix currencies. */
import { cleanup, render, screen } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it } from 'vitest';
import { HowLyraWorks } from '@/components/HowLyraWorks';
import { LiveWire } from '@/components/LiveWire';
import { CalendarView } from '@/components/calendar/CalendarView';
import type { FeedItem } from '@/lib/feed';
import { weightText, withPortfolioWeights } from '@/lib/portfolio-totals';
import type { PortfolioHolding } from '@/types/scanner';

afterEach(cleanup);

const calendar = (source: 'live' | 'sample', updatedAt: string | null) =>
  render(<CalendarView signals={[]} events={[]} source={source} updatedAt={updatedAt} todayIso="2026-12-07" />).container.textContent!;

describe('screens fed by a job that has stopped', () => {
  it('the calendar reports the recorded event source read and makes no schedule promise', () => {
    const text = calendar('live', '2026-10-26T22:10:00Z');
    // 10:10pm UTC on 26 Oct is the 27th in Sydney, the calendar's own zone when the reader has saved none.
    expect(text).toContain('Calendar read Tue 27 Oct');
    expect(text).not.toContain('Last synced');
    expect(text).not.toMatch(/nightly/i);
    cleanup();
    expect(calendar('live', null)).toContain('Event source read time not recorded');
    cleanup();
    expect(calendar('sample', null)).not.toMatch(/nightly|lights up/i);
  });

  it('How it works promises no nightly job', () => {
    expect(renderToStaticMarkup(<HowLyraWorks />)).not.toMatch(/nightly/i);
  });
});

describe('the sample badge on the wire', () => {
  it('shows only when sample rows are on screen', () => {
    render(<LiveWire items={[]} />);
    expect(screen.queryByText('Sample')).toBeNull();
    cleanup();
    const sample = { id: '1', kind: 'news', tone: 'neutral', text: 'Example', time: '2026-12-07T00:00:00Z', source: 'Example', sample: true } as FeedItem;
    render(<LiveWire items={[sample]} />);
    expect(screen.getByText('Sample')).toBeTruthy();
  });
});

describe('holding weights', () => {
  const holding = (symbol: string, currency: string, marketValue: number) =>
    ({ symbol, currency, marketValue, currentPrice: 1, portfolioWeight: 0, quantity: marketValue, averagePrice: 1, unrealisedPnl: 0 }) as PortfolioHolding;

  it('are within each currency, and say so, when two currencies are held', () => {
    const rows = withPortfolioWeights([holding('NVDA', 'USD', 300), holding('MSFT', 'USD', 100), holding('CBA.AX', 'AUD', 50)]);
    expect(rows.map(weightText)).toEqual(['75.0% of USD', '25.0% of USD', '100.0% of AUD']);
    expect(rows.every((row) => Number.isNaN(row.portfolioWeight))).toBe(true);
  });

  it('are plain percentages for one currency', () => {
    expect(withPortfolioWeights([holding('NVDA', 'USD', 300), holding('MSFT', 'USD', 100)]).map(weightText)).toEqual(['75.0%', '25.0%']);
  });
});
