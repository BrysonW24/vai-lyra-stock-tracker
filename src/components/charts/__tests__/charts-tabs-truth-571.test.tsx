// @vitest-environment jsdom
/** Row 571: on Solo the macro tabs say what is true per tab, from the same source /economy reads (ABS and RBA). */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { demoDashboardData } from '@/lib/demo-data';
import { ChartsTabs } from '@/components/charts/ChartsTabs';
import { ECONOMY_SERIES } from '@/lib/economy/series';
import { primaryFigure, secondaryFigure } from '@/components/economy/economy-format';
import type { EconomyIndicator } from '@/lib/economy/types';

afterEach(cleanup);

const open = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

describe('Solo charts tabs', () => {
  it('Economy points at the live ABS and RBA page instead of saying the feeds are not connected', () => {
    render(<ChartsTabs portfolio={null} pageMode="solo" />);
    open('Economy');
    const text = document.body.textContent ?? '';
    expect(text).toContain('Live ABS and RBA figures are on the');
    expect(text).not.toContain('not connected');
    expect(screen.getByRole('link', { name: 'Economy page' }).getAttribute('href')).toBe('/economy');
  });

  it('Markets and Commodities say only what is not connected, and point at the live cash rate and inflation', () => {
    render(<ChartsTabs portfolio={null} pageMode="solo" />);
    open('Markets');
    expect(document.body.textContent).toContain('Market charts (yield curves, credit, volatility, global indices) are not connected yet');
    expect(document.body.textContent).not.toContain('FRED / RBA');
    open('Commodities');
    expect(document.body.textContent).toContain('Commodity charts are not connected yet');
  });
});

describe('the GDP tile words match its figures', () => {
  it('measures says the headline is the yearly change, because the figure above it is "over the year"', () => {
    const gdp = ECONOMY_SERIES.find((d) => d.id === 'gdp')!;
    expect(gdp.measures).not.toMatch(/change on the previous quarter/);
    expect(gdp.measures).toMatch(/over the year/);
    const indicator = { id: 'gdp', provenance: 'live', value: 0.3, annual: 1.8, previous: 0.2, unit: 'percentChange', period: '2026-Q2' } as unknown as EconomyIndicator;
    expect(primaryFigure(indicator)).toBe('+1.8% over the year');
    expect(secondaryFigure(indicator)).toMatch(/\+0\.3% in the /);
  });
});

describe('the market strip reads the same GDP wording as the tile', () => {
  it('has no "on the previous quarter" left in the macro sources', async () => {
    const { getMacroContext } = await import('@/lib/macro-context');
    const snapshot = await getMacroContext('AU');
    expect(snapshot.indicators.find((i) => i.label === 'GDP (YoY)')?.change).toBe('+0.2% in the March quarter 2026');
  });
});

it('shows measured scan counts without counting duplicate or sample rows as market coverage', () => {
  const base = { ...demoDashboardData.signals[0], symbol: 'AAA', sample: false, lastUpdated: '2026-12-09T04:00:00Z' };
  const signals = [base, base, { ...base, symbol: 'BBB', sample: true }];
  const { rerender } = render(<ChartsTabs portfolio={null} pageMode="solo" signals={signals} />);
  open('Markets');
  const panel = screen.getByRole('region', { name: 'Scan breakdown' });
  expect(panel.textContent).toContain('1 scanned name');
  expect(panel.textContent).toContain('Latest reading');
  rerender(<ChartsTabs portfolio={null} pageMode="solo" signals={[{ ...base, sample: true }]} />);
  expect(screen.queryByRole('region', { name: 'Scan breakdown' })).toBeNull();
});
