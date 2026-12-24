// @vitest-environment jsdom
/** A sort is offered only for a figure some listing holds; empty figures come last, and a tie runs in date order. */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => '/ipos' }));
vi.mock('@/components/SourceFavicon', () => ({ SourceFavicon: () => null }));

import { IpoExplorer } from '@/components/ipos/IpoExplorer';
import { getIpos, type IpoCompany } from '@/lib/ipos';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-24T03:00:00Z'));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

/** A row as the live calendar stores one: a company and a date, and no figure at all. */
const bare = (symbol: string, ipoDate: string, patch: Partial<IpoCompany> = {}): IpoCompany => ({
  ...getIpos()[0]!, symbol, companyName: `${symbol} Robotics`, category: 'software', status: 'recent', ipoDate,
  valuationUsdM: Number.NaN, proceedsUsdM: Number.NaN, returnSinceIpoPct: undefined, revenueGrowthPct: undefined,
  revenueTtmUsdM: undefined, netIncomeUsdM: undefined, profitable: false, ...patch,
});
const view = (ipos: IpoCompany[]) => render(<IpoExplorer ipos={ipos} source="live" updatedAt="2026-12-24T00:00:00Z" />);
const phoneOrder = () => within(screen.getByRole('list', { name: 'Listing rows' })).getAllByRole('link').map((row) => row.getAttribute('href')!.replace('/ipos/', ''));
const tableOrder = () => [...document.querySelectorAll('tbody tr a')].map((a) => a.getAttribute('href')!.replace('/ipos/', ''));
const openSort = () => fireEvent.click(screen.getByRole('button', { name: 'Sort' }));
const phoneSorts = () => within(screen.getByRole('group', { name: 'Sort by' })).getAllByRole('radio').map((choice) => choice.closest('label')?.textContent);
const tableSorts = () => [...screen.getByDisplayValue<HTMLSelectElement>('Sort: Date').options].map((option) => option.textContent);

describe('sorting new listings', () => {
  // Handed over out of date order, so a sort that ties everything cannot pass by luck.
  const three = [bare('OLD', '2026-11-20'), bare('NEW', '2026-12-18'), bare('MID', '2026-12-02')];

  it('offers Date alone when no listing holds a figure, on the phone and over the table', () => {
    view(three);
    expect(tableSorts()).toEqual(['Sort: Date']);
    expect(screen.queryByRole('button', { name: /Sort by (Valuation|Raised|Return|Growth)/ })).toBeNull();
    expect(phoneOrder()).toEqual(['NEW', 'MID', 'OLD']);
    openSort();
    expect(phoneSorts()).toEqual(['Date']);
  });

  it('offers a figure once one listing holds it, puts the empty ones last and keeps them in date order', () => {
    view([...three, bare('BIG', '2026-10-15', { valuationUsdM: 900 })]);
    expect(tableSorts()).toEqual(['Sort: Date', 'Sort: Valuation']);
    openSort();
    expect(phoneSorts()).toEqual(['Date', 'Valuation']);
    fireEvent.click(screen.getByRole('radio', { name: 'Valuation' }));
    expect(phoneOrder()).toEqual(['BIG', 'NEW', 'MID', 'OLD']);
    expect(tableOrder()).toEqual(['BIG', 'NEW', 'MID', 'OLD']);
  });

  it('breaks a tie on the figure by date, from the table heading too', () => {
    view([bare('OLD', '2026-11-20', { proceedsUsdM: 80 }), bare('NEW', '2026-12-18', { proceedsUsdM: 80 }), bare('TOP', '2026-11-02', { proceedsUsdM: 300 })]);
    fireEvent.change(screen.getByDisplayValue('Sort: Date'), { target: { value: 'proceedsUsdM' } });
    expect(phoneOrder()).toEqual(['TOP', 'NEW', 'OLD']);
    fireEvent.click(screen.getByRole('button', { name: /Sort by Raised/ }));
    expect(tableOrder()).toEqual(['NEW', 'OLD', 'TOP']);
  });

  it('leaves every empty row out of the summary, and keeps a counted zero', () => {
    const { container } = view(three);
    const summary = container.querySelector('details section.grid') as HTMLElement;
    const labels = [...summary.querySelectorAll('p.uppercase')].map((label) => label.textContent);
    expect(labels).toEqual(['Tracked IPOs', 'Priced', 'Upcoming', 'Recent']);
    expect([...summary.querySelectorAll('p')].filter((line) => line.textContent === '-')).toEqual([]);
    expect(summary.textContent).toContain('Priced0');
    for (const box of summary.children) expect(box.textContent).not.toBe('');
  });
});
