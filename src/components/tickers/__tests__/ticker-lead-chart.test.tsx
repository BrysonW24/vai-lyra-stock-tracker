// @vitest-environment jsdom
/** The dated chart the stock page leads with (v3 review, money screens, 2), and the price paid drawn on it. */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { TickerLeadChart } from '@/components/tickers/TickerLeadChart';
import { pricePaid } from '@/components/tickers/price-paid';
import type { PortfolioHolding } from '@/types/scanner';

afterEach(cleanup);

// A close every calendar day through 23 Dec 2026: 100 a year back, rising by one a day, so the last month runs 435 to 465.
const points = Array.from({ length: 366 }, (_, i) => ({ date: new Date(Date.UTC(2025, 11, 23 + i)).toISOString().slice(0, 10), value: 100 + i }));
const usd = { currency: 'USD', points };
const days = (box: HTMLElement) => [...box.querySelectorAll('[data-foot-day]')].map((day) => day.textContent);
const levels = (box: HTMLElement) => [...box.querySelectorAll('[data-level]')].map((line) => Number(line.getAttribute('data-level')));

describe('the chart the stock page leads with', () => {
  it('opens on a month, with its first, middle and last day and the prices beside it', () => {
    const { container } = render(<TickerLeadChart symbol="NVDA" series={usd} />);
    expect(days(container)).toEqual(['23 Nov', '8 Dec', '23 Dec']);
    expect(screen.getByRole('img').getAttribute('aria-label')).toBe('NVDA daily closes over a month, from US$435.00 to US$465.00');
    expect(container.querySelector('[data-price-chart]')?.textContent).toContain('460');
    expect(screen.getAllByRole('radio').map((option) => option.textContent)).toEqual(['1M', '3M', '1Y']);
  });

  it('draws the range the reader picks, with the year on a day from another year', () => {
    const { container } = render(<TickerLeadChart symbol="NVDA" series={usd} />);
    fireEvent.click(screen.getByRole('radio', { name: '1Y' }));
    expect(days(container)[0]).toBe('23 Dec 2025');
    expect(days(container)[2]).toBe('23 Dec');
    expect(screen.getByRole('img').getAttribute('aria-label')).toContain('over a year, from US$100.00 to US$465.00');
  });

  it('draws the level and the price paid across it and names both under it', () => {
    const { container } = render(<TickerLeadChart symbol="NVDA" series={usd} accountLevel={470} paid={440} />);
    expect(levels(container)).toEqual([470, 440]);
    const named = container.querySelector('[data-chart-lines]')?.textContent ?? '';
    expect(named).toContain('Your levelUS$470.00');
    expect(named).toContain('You paidUS$440.00');
    expect(named).not.toContain('off this chart');
    expect(screen.getByRole('img').getAttribute('aria-label')).toContain('with your level US$470.00, you paid US$440.00');
  });

  it('names a price far from the closes and says it is off the chart, never drawing it', () => {
    const { container } = render(<TickerLeadChart symbol="NVDA" series={usd} paid={166} />);
    expect(levels(container)).toEqual([]);
    expect(container.querySelector('[data-chart-lines]')?.textContent).toBe('You paidUS$166.00 · off this chart');
    // A year of closes reaches back to it, so there it is drawn.
    fireEvent.click(screen.getByRole('radio', { name: '1Y' }));
    expect(levels(container)).toEqual([166]);
    expect(container.querySelector('[data-chart-lines]')?.textContent).toBe('You paidUS$166.00');
  });

  it('names no line when the reader has none', () => {
    const { container } = render(<TickerLeadChart symbol="NVDA" series={usd} paid={null} />);
    expect(container.querySelector('[data-chart-lines]')).toBeNull();
  });

  it('draws nothing with no read, one close or no currency', () => {
    expect(render(<TickerLeadChart symbol="NVDA" />).container.innerHTML).toBe('');
    expect(render(<TickerLeadChart symbol="NVDA" series={{ currency: 'USD', points: points.slice(-1) }} />).container.innerHTML).toBe('');
    expect(render(<TickerLeadChart symbol="NVDA" series={{ currency: '', points }} />).container.innerHTML).toBe('');
  });
});

describe('the price paid', () => {
  const lot = (over: Partial<PortfolioHolding>) => ({ symbol: 'NVDA', quantity: 10, averagePrice: 160, currency: 'USD', ...over }) as PortfolioHolding;

  it('is the cost of every lot over the shares held', () => {
    expect(pricePaid([lot({})], 'nvda', 'USD')).toBe(160);
    expect(pricePaid([lot({}), lot({ quantity: 30, averagePrice: 180 })], 'NVDA', 'USD')).toBe(175);
  });

  it('reads this name only, and not a lot that was retired', () => {
    expect(pricePaid([lot({}), lot({ symbol: 'MSFT', averagePrice: 500 })], 'NVDA', 'USD')).toBe(160);
    expect(pricePaid([lot({ retired: true })], 'NVDA', 'USD')).toBeNull();
  });

  it.each([
    ['a lot with no cost saved', [lot({}), lot({ averagePrice: 0 })]],
    ['splits still being read', [lot({ splitCheck: 'pending' })]],
    ['splits that could not be read', [lot({ splitCheck: 'failed' })]],
    ['a count unclear across a split', [lot({ splitUnclear: true })]],
    ['no lot at all', []],
  ] as [string, PortfolioHolding[]][])('is not said with %s', (_name, lots) => {
    expect(pricePaid(lots, 'NVDA', 'USD')).toBeNull();
  });

  it('is not said in a currency other than the chart', () => {
    expect(pricePaid([lot({})], 'NVDA', 'AUD')).toBeNull();
    expect(pricePaid([lot({})], 'NVDA', undefined)).toBeNull();
  });
});
