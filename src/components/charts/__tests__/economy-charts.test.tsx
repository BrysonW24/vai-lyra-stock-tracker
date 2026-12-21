// @vitest-environment jsdom
/**
 * The Economy tab of /charts as explore-charts.html frame 1 draws it: one stored series leads with its figure
 * and a period switch, and each other chart is a row that opens its own page.
 */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { ChartsTabs } from '@/components/charts/ChartsTabs';
import type { EconomyIndicator } from '@/lib/economy/types';

afterEach(cleanup);

/** Quarters from the March quarter 2023; 15 of them end in the September quarter 2026. */
const quarters = (n: number) => Array.from({ length: n }, (_, k) => ({ period: `${2023 + Math.floor(k / 4)}-Q${(k % 4) + 1}`, value: 0.3 + (k % 3) * 0.1 }));
const ind = (id: string, over: Partial<EconomyIndicator> = {}): EconomyIndicator => ({
  id, label: id, value: 0.4, previous: 0.3, unit: 'percentChange', period: '2026-Q3', provenance: 'live', measures: '', agency: 'ABS',
  seriesKey: 'X', sourceUrl: 'https://abs.gov.au', history: quarters(15), annual: 1.9, annualSpan: '2025-Q3 to 2026-Q3', ...over,
});
const monthly = (id: string, value: number) => ind(id, { label: id, value, unit: 'percent', period: '2026-10', annual: Number.NaN, annualSpan: '' });
const missing = (id: string) => ind(id, { provenance: 'unavailable', value: Number.NaN });
const economy = (indicators: EconomyIndicator[]) => render(<ChartsTabs portfolio={null} pageMode="supabase" defaultTab="Economy" economy={indicators} />);

describe('the Economy tab on Production and Solo', () => {
  it('leads with growth over the year, says what the line is, and opens the figure from its number', () => {
    economy([ind('gdp'), ind('gdpPerCapita', { annual: 0.5 })]);
    const card = screen.getByRole('region', { name: 'Growth over the year' });
    expect(card.textContent).toContain('+1.9%');
    // The number is a year's growth and the stored series is each quarter's: a reader must not take one for the other.
    expect(card.textContent).toContain('September quarter 2026 \u00b7 line is quarterly growth');
    expect(within(card).getByRole('link').getAttribute('href')).toBe('/economy/gdp');
    expect(document.body.textContent).not.toMatch(/example|sample|illustrative/i);
    expect(document.body.textContent).toContain('Figures: ABS and RBA');
    expect(document.body.textContent).not.toContain('Nothing is drawn here');
  });

  it('offers only the periods the series covers, opens on 2 years, and redraws for another', () => {
    economy([ind('gdp')]);
    expect(screen.getAllByRole('radio').map((r) => r.textContent)).toEqual(['1Y', '2Y', 'Max']);
    expect(screen.getByRole('radio', { name: '2Y' }).getAttribute('aria-checked')).toBe('true');
    expect(screen.getByRole('img').getAttribute('aria-label')).toMatch(/^Growth each quarter, from .* in September quarter 2024 to .* in September quarter 2026$/);
    fireEvent.click(screen.getByRole('radio', { name: 'Max' }));
    expect(screen.getByRole('img').getAttribute('aria-label')).toContain('in March quarter 2023 to');
  });

  it('gives each other chart a row with its figure and period, opening its own page', () => {
    economy([monthly('cashRate', 3.6), monthly('unemployment', 4.3), ind('gdp'), ind('gdpPerCapita', { annual: 0.5 })]);
    const rows = within(screen.getByRole('region', { name: 'More economy charts' })).getAllByRole('link');
    expect(rows.map((row) => row.getAttribute('href'))).toEqual(['/economy/gdpPerCapita', '/economy/unemployment', '/economy/cashRate']);
    expect(rows[0].textContent).toBe('GDP per person+0.5% \u00b7 Year to Sep qtr 2026');
    expect(rows[1].textContent).toContain('4.3% \u00b7 Oct 2026');
    // The RBA's monthly figure is the month's average, not its target.
    expect(rows[2].textContent).toContain('Oct 2026 average');
  });

  it('does not call a quarter\u2019s growth a year\u2019s when the yearly figure is not for the same quarter', () => {
    economy([ind('gdp', { annualSpan: '2025-Q2 to 2026-Q2' })]);
    const card = screen.getByRole('region', { name: 'Growth in the quarter' });
    expect(card.textContent).toContain('+0.4%');
    expect(card.textContent).not.toContain('over the year');
  });

  it('leads with the next chart when growth could not be read, and says there are none when nothing could', () => {
    economy([missing('gdp'), monthly('unemployment', 4.3), monthly('cashRate', 3.6)]);
    expect(screen.getByRole('region', { name: 'unemployment' }).textContent).toContain('4.3%');
    expect(within(screen.getByRole('region', { name: 'More economy charts' })).getAllByRole('link')).toHaveLength(1);
    cleanup();
    economy([missing('gdp')]);
    expect(screen.queryByTestId('economy-charts')).toBeNull();
    expect(document.body.textContent).toContain('No charts yet.');
  });
});
