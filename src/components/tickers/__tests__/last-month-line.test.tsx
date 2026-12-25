// @vitest-environment jsdom
/** The small line beside the price on a stock's page (ticker-v3.html, frame 1), for a made-up company. */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { LastMonthLine } from '@/components/tickers/LastMonthLine';

afterEach(cleanup);

// A close every calendar day through 23 Dec 2026: 100 a year back, rising by one a day.
const points = Array.from({ length: 366 }, (_, i) => ({ date: new Date(Date.UTC(2025, 11, 23 + i)).toISOString().slice(0, 10), value: 100 + i }));
const line = (series?: { currency: string; points: typeof points }) => render(<LastMonthLine symbol="NWR" series={series} />).container;

describe('the last month beside the price', () => {
  it('draws the last month alone out of a year of closes, and says so', () => {
    const box = line({ currency: 'USD', points });
    expect(screen.getByText('Last month')).toBeTruthy();
    expect(screen.getByRole('img', { name: 'NWR daily closes over the last month, from US$435.00 to US$465.00' })).toBeTruthy();
    expect(box.querySelector('[data-line="up"]')).toBeTruthy();
    // The dashed line marks where the month began.
    expect(box.querySelector('[data-start]')).toBeTruthy();
  });

  it('is drawn as a fall when the month ended lower, whatever the year did', () => {
    const turned = points.map((point, i) => ({ ...point, value: i < 336 ? point.value : 700 - i }));
    expect(line({ currency: 'USD', points: turned }).querySelector('[data-line="down"]')).toBeTruthy();
  });

  it('names the day a new listing starts, never a month it does not have', () => {
    line({ currency: 'USD', points: points.slice(-10) });
    expect(screen.getByText('Since 14 Dec')).toBeTruthy();
    expect(screen.queryByText('Last month')).toBeNull();
    expect(screen.getByRole('img').getAttribute('aria-label')).toContain('since 14 Dec');
  });

  it('draws nothing and says nothing with no read, one close or no currency', () => {
    expect(line().innerHTML).toBe('');
    expect(line({ currency: 'USD', points: points.slice(-1) }).innerHTML).toBe('');
    expect(line({ currency: '', points }).innerHTML).toBe('');
  });
});
