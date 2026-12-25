// @vitest-environment jsdom
/**
 * explore-charts.html, the Markets and Commodities tabs on Production: Lyra's recorded closes drawn in the
 * drawing's order (one chart leads, a row for each of the others), in place of "not connected".
 */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { ChartsTabs } from '@/components/charts/ChartsTabs';
import type { ChartedRead, ChartedSeries } from '@/lib/world/charted';

afterEach(cleanup);

const shownText = () => (document.body.textContent ?? '').replace(/\u00a0/g, ' ');
const open = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

/** Sessions on consecutive weekdays ending Wed 23 Dec 2026, oldest first. */
function weekdays(count: number): string[] {
  const days: string[] = [];
  const day = new Date('2026-12-23T12:00:00Z');
  while (days.length < count) {
    if (day.getUTCDay() !== 0 && day.getUTCDay() !== 6) days.unshift(day.toISOString().slice(0, 10));
    day.setUTCDate(day.getUTCDate() - 1);
  }
  return days;
}

const series = (over: Partial<ChartedSeries> & Pick<ChartedSeries, 'symbol' | 'name' | 'tab' | 'kind' | 'closes'>): ChartedSeries => ({ days: weekdays(over.closes.length), ...over });

const gold = series({ symbol: 'GC=F', name: 'Gold', tab: 'Commodities', kind: 'commodity', per: 'troy ounce', closes: [4400, 4500, 4545] });
const oil = series({ symbol: 'CL=F', name: 'Crude oil', tab: 'Commodities', kind: 'commodity', per: 'barrel', closes: [60, 58.4, 57.83] });
const sp = series({ symbol: '^GSPC', name: 'S&P 500', tab: 'Markets', kind: 'index', closes: [6700, 6800, 6845.5] });
const asx = series({ symbol: '^AXJO', name: 'ASX 200', tab: 'Markets', kind: 'index', closes: [8900, 8850, 8850] });
const ok = (...all: ChartedSeries[]): ChartedRead => ({ status: 'ok', series: all });

const tabs = (stored?: ChartedRead) => render(<ChartsTabs portfolio={null} pageMode="supabase" defaultTab="Economy" stored={stored} />);

describe('the tab row', () => {
  it('is one row that scrolls sideways, as drawn, not two lines', () => {
    tabs();
    const row = screen.getByRole('button', { name: 'Commodities' }).parentElement!;
    expect(row.className).toMatch(/overflow-x-auto/);
    expect(row.className).not.toMatch(/flex-wrap/);
  });
});

describe('Commodities, with recorded closes', () => {
  it('leads with the first series: its close in US dollars, the move on the day and the day of the close', () => {
    tabs(ok(sp, gold, oil));
    open('Commodities');
    const lead = screen.getByRole('region', { name: 'Gold' });
    expect(within(lead).getByText('US$4,545')).toBeTruthy();
    expect(lead.textContent).toContain('+1.0%');
    expect(lead.textContent).toContain('on the day');
    expect(lead.textContent).toContain('Futures, US dollars per troy ounce · At the close Wed 23 Dec');
    expect(within(lead).getByRole('img').getAttribute('aria-label')).toBe('Gold, from US$4,400 on Mon 21 Dec to US$4,545 on Wed 23 Dec');
    expect(shownText()).not.toContain('not connected');
    expect(shownText()).not.toContain('S&P 500');
  });

  it('lists the others under it, each leading with its close and move, and a row puts its chart in the lead', () => {
    tabs(ok(gold, oil));
    open('Commodities');
    const more = screen.getByRole('region', { name: 'More commodity charts' });
    const row = within(more).getByRole('button', { name: /Crude oil/ });
    expect(row.textContent).toContain('US$57.83 -1.0%');
    fireEvent.click(row);
    expect(screen.getByRole('region', { name: 'Crude oil' }).textContent).toContain('US$57.83');
    expect(within(screen.getByRole('region', { name: 'More commodity charts' })).getByRole('button', { name: /Gold/ }).textContent).toContain('US$4,545 +1.0%');
  });

  it('says on each row what the price buys and the day it is from, so an old price never passes for the lead\'s day', () => {
    const copper = series({ symbol: 'HG=F', name: 'Copper', tab: 'Commodities', kind: 'commodity', per: 'pound', closes: [4.1, 4.25], days: ['2026-11-30', '2026-12-01'] });
    tabs(ok(gold, oil, copper));
    open('Commodities');
    const more = within(screen.getByRole('region', { name: 'More commodity charts' }));
    expect(more.getByRole('button', { name: /Crude oil/ }).textContent).toContain('Per barrel · Wed 23 Dec');
    expect(more.getByRole('button', { name: /Copper/ }).textContent).toContain('Per pound · Tue 1 Dec');
    // In the lead it names the same unit and its own day.
    fireEvent.click(more.getByRole('button', { name: /Copper/ }));
    expect(screen.getByRole('region', { name: 'Copper' }).textContent).toContain('Futures, US dollars per pound · At the close Tue 1 Dec');
  });

  it('names where the closes come from', () => {
    tabs(ok(gold));
    open('Commodities');
    expect(shownText()).toContain("Closes: Lyra's own record of each session");
    expect(screen.queryByRole('region', { name: 'More commodity charts' })).toBeNull();
  });
});

describe('Markets, with recorded closes', () => {
  it('writes an index as a level with no dollar sign, and a day with no change as +0.0%', () => {
    tabs(ok(sp, asx, gold));
    open('Markets');
    const lead = screen.getByRole('region', { name: 'S&P 500' });
    expect(within(lead).getByText('6,846')).toBeTruthy();
    expect(lead.textContent).toContain('At the close Wed 23 Dec');
    expect(lead.textContent).not.toContain('$');
    expect(within(screen.getByRole('region', { name: 'More market charts' })).getByRole('button', { name: /ASX 200/ }).textContent).toContain('8,850 +0.0%');
    expect(within(screen.getByRole('region', { name: 'More market charts' })).getByText('Wed 23 Dec')).toBeTruthy();
    expect(shownText()).not.toContain('Gold');
  });
});

describe('the period switch', () => {
  it('offers only the periods the record reaches, and Max for the rest', () => {
    // 90 sessions is about four months: one and three months are covered, and there is more beyond three.
    const long = series({ symbol: 'GC=F', name: 'Gold', tab: 'Commodities', kind: 'commodity', closes: Array.from({ length: 90 }, (_, i) => 4000 + i) });
    tabs(ok(long));
    open('Commodities');
    const periods = within(screen.getByRole('radiogroup', { name: 'Period for Gold' })).getAllByRole('radio');
    expect(periods.map((p) => p.textContent)).toEqual(['1M', '3M', 'Max']);
    expect(periods.find((p) => p.getAttribute('aria-checked') === 'true')?.textContent).toBe('3M');
    fireEvent.click(periods[0]!);
    // One month back from Wed 23 Dec is Mon 23 Nov.
    expect(screen.getByRole('img').getAttribute('aria-label')).toMatch(/^Gold, from US\$4,0\d\d on Mon 23 Nov to US\$4,089 on Wed 23 Dec$/);
    fireEvent.click(periods[2]!);
    expect(screen.getByRole('img').getAttribute('aria-label')).toMatch(/^Gold, from US\$4,000 on /);
  });

  it('has no switch when the record is shorter than a month', () => {
    tabs(ok(gold));
    open('Commodities');
    expect(screen.queryByRole('radiogroup')).toBeNull();
  });
});

describe('when the closes could not be read', () => {
  it('says so in red with a way to try again, and draws nothing', () => {
    tabs({ status: 'failed' });
    open('Commodities');
    expect(screen.getByRole('alert').textContent).toContain('These charts did not load.');
    expect(shownText()).toContain('Nothing is shown rather than something out of date.');
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
    expect(screen.queryByRole('img')).toBeNull();
    expect(shownText()).not.toContain('not connected');
  });
});

describe('when nothing is recorded', () => {
  it('says what is not drawn, as before, for a read with no series and for Solo with no record', () => {
    tabs(ok());
    open('Commodities');
    expect(shownText()).toContain('No commodity charts yet.');
    cleanup();
    tabs({ status: 'none' });
    open('Markets');
    expect(shownText()).toContain('No market charts yet.');
  });
});
