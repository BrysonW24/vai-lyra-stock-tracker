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

/** The page's words: a line's last words are kept together with a no-break space. */
const shownText = () => (document.body.textContent ?? '').replace(/\u00a0/g, ' ');
const open = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

describe('Solo charts tabs', () => {
  it('Economy points at the live ABS and RBA page instead of saying the feeds are not connected', () => {
    render(<ChartsTabs portfolio={null} pageMode="solo" />);
    open('Economy');
    const text = shownText();
    expect(text).toContain('No charts yet.');
    expect(text).toContain('The figures are on the Economy page.');
    expect(text).not.toContain('not connected');
    expect(screen.getByRole('link', { name: "Open Australia's economy" }).getAttribute('href')).toBe('/economy');
  });

  it('Markets and Commodities say only what is not connected, and point at the live cash rate and inflation', () => {
    render(<ChartsTabs portfolio={null} pageMode="solo" />);
    open('Markets');
    expect(shownText()).toContain('Yield curves, credit, volatility and global indices are not connected.');
    expect(shownText()).toContain('The RBA cash rate is on the Economy page.');
    expect(shownText()).not.toContain('FRED / RBA');
    open('Commodities');
    expect(shownText()).toContain('Commodity prices are not connected here.');
    expect(shownText()).toContain('Australian inflation and the cash rate are on the Economy page.');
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
  // The bars are real, so the line saying nothing is drawn is not under them.
  expect(document.body.textContent).toContain("Setups: Lyra's own scan");
  expect(document.body.textContent).not.toContain('Nothing is drawn here until it is real data');
  rerender(<ChartsTabs portfolio={null} pageMode="solo" signals={[{ ...base, sample: true }]} />);
  expect(screen.queryByRole('region', { name: 'Scan breakdown' })).toBeNull();
  expect(document.body.textContent).toContain('Nothing is drawn here until it is real data');
});

it('dates the scan by the close its scores came from, not by when the prices were fetched', () => {
  // Fetched on Monday 21 December, from Friday's close.
  const friday = { ...demoDashboardData.signals[0], symbol: 'AAA', sample: false, scoredOn: 'daily' as const, scoredDay: '2026-12-18', lastUpdated: '2026-12-21T02:52:00Z' };
  const words = () => screen.getByRole('region', { name: 'Scan breakdown' }).textContent;
  const { rerender } = render(<ChartsTabs portfolio={null} pageMode="supabase" signals={[friday, { ...friday, symbol: 'BBB' }]} />);
  open('Markets');
  expect(words()).toContain("Lyra's scores from the close on Fri 18 Dec");
  expect(words()).not.toContain('21 Dec');
  expect(words()).not.toContain('Latest reading');
  // One name a day behind, and one from the stored hourly scan, which has only its time.
  rerender(<ChartsTabs portfolio={null} pageMode="supabase" signals={[friday, { ...friday, symbol: 'BBB', scoredDay: '2026-12-17' }, { ...friday, symbol: 'CCC', scoredDay: undefined, scoredOn: undefined, lastUpdated: '2026-12-18T20:30:00Z' }]} />);
  expect(words()).toContain("Lyra's scores from closes between Thu 17 Dec and Fri 18 Dec");
  expect(words()).toContain('1 from the stored scan · Latest reading');
});

it("counts setups under the word Radar uses for them", () => {
  const base = { ...demoDashboardData.signals[0], sample: false };
  render(<ChartsTabs portfolio={null} pageMode="solo" signals={[{ ...base, symbol: 'AAA', status: 'watchlist_setup' }, { ...base, symbol: 'BBB', status: 'strong_setup' }]} />);
  open('Markets');
  const panel = screen.getByRole('region', { name: 'Scan breakdown' });
  expect(panel.textContent).toContain('Forming');
  expect(panel.textContent).toContain('Strong');
  expect(panel.textContent).not.toMatch(/Watchlist Setup/i);
});
