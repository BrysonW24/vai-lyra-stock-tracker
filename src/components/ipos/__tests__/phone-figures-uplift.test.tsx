// @vitest-environment jsdom
/** A phone listing row leads with the move since listing over the day; a figure Lyra does not hold is left out, never shown as a dash. */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => '/ipos' }));

import { IpoExplorer } from '@/components/ipos/IpoExplorer';
import { getIpos, listingRows } from '@/lib/ipos';
import { writtenDay } from '@/lib/local-day';

afterEach(cleanup);

const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);
const first = (patch: Record<string, unknown>) => [{ ...getIpos()[0]!, status: 'recent', ipoDate: daysAgo(5), valuationUsdM: Number.NaN, proceedsUsdM: Number.NaN, returnSinceIpoPct: undefined, ...patch }] as ReturnType<typeof getIpos>;
/** The listing's row on a phone: the link inside the phone list. */
const row = (ipos: ReturnType<typeof getIpos>) => {
  render(<IpoExplorer ipos={ipos} source="live" updatedAt="2026-12-09T00:00:00Z" />);
  return within(screen.getByRole('list', { name: 'Listing rows' })).getByRole('link');
};
/** A day as the row writes it: "4 Dec", with the year after it only when it is not this year. */
const dayOnRow = (iso: string) => writtenDay(iso).replace(/ \d{4}$/, '');

describe('phone listing row, as explore-ipos.html draws it', () => {
  afterEach(() => vi.useRealTimers());

  it('shows the day alone when no return is held: no figure and no dash', () => {
    const link = row(first({}));
    expect(within(link).getByText(new RegExp(`^Listed ${dayOnRow(daysAgo(5))}`))).toBeTruthy();
    expect(within(link).queryByText(/%/)).toBeNull();
    expect(link.textContent).not.toMatch(/ - |-$/);
  });

  it('leads with the move since listing when it is held, up or down', () => {
    expect(within(row(first({ returnSinceIpoPct: 12.5 }))).getByText('+12.5%').className).toContain('text-positive');
    cleanup();
    expect(within(row(first({ returnSinceIpoPct: -3 }))).getByText('-3.0%').className).toContain('text-negative');
  });

  it('keeps the raise and the value off the row: they are on the listing\'s own page, one tap down', () => {
    const ipos = first({ proceedsUsdM: 1200, valuationUsdM: 19300, returnSinceIpoPct: -3 });
    const link = row(ipos);
    expect(link.getAttribute('href')).toBe(`/ipos/${ipos[0]!.symbol}`);
    expect(link.textContent).not.toMatch(/Raised|Val|\$/);
    // The page that link opens lists both, from the same record.
    const opened = listingRows(ipos[0]!, { status: 'recent', figure: true }).map(([name]) => name);
    expect(opened).toEqual(expect.arrayContaining(['Raised', 'Value at listing']));
  });

  it('puts the ticker over the company and its sector, and leaves the sector out when it is not known', () => {
    const named = first({ symbol: 'ZZTOP', companyName: 'Zed Top Robotics', category: 'software' });
    expect(within(row(named)).getByText('ZZTOP')).toBeTruthy();
    expect(screen.getByText('Zed Top Robotics · Software')).toBeTruthy();
    cleanup();
    row(first({ symbol: 'ZZTOP', companyName: 'Zed Top Robotics', category: 'uncategorised' }));
    expect(screen.getByText('Zed Top Robotics', { selector: 'span' })).toBeTruthy();
    expect(screen.queryByText(/Not categorised/, { selector: 'li span' })).toBeNull();
  });

  it('writes the day without the year this year and with it for another year, and says Expected for a deal that has not traded', () => {
    // A fixed clock: 9 Dec 2026 in every time zone, so the year rule cannot turn with the calendar.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-09T03:00:00Z'));
    expect(within(row(first({ ipoDate: '2026-12-04' }))).getByText('Listed 4 Dec')).toBeTruthy();
    cleanup();
    render(<IpoExplorer ipos={first({ ipoDate: '2025-11-03' })} source="live" updatedAt="2026-12-09T00:00:00Z" />);
    fireEvent.click(screen.getByRole('button', { name: 'Show all 1' }));
    expect(within(screen.getByRole('list', { name: 'Listing rows' })).getByText('Listed 3 Nov 2025')).toBeTruthy();
    cleanup();
    render(<IpoExplorer ipos={[...first({ symbol: 'UPC', status: 'upcoming', ipoDate: '2026-12-20' }), ...first({ symbol: 'PRC', status: 'priced', ipoDate: '2026-12-12' })]} source="live" updatedAt="2026-12-09T00:00:00Z" />);
    fireEvent.click(screen.getByRole('radio', { name: 'Upcoming' }));
    const list = within(screen.getByRole('list', { name: 'Listing rows' }));
    expect(list.getByText('Expected 20 Dec')).toBeTruthy();
    expect(list.getByText('Priced, expected 12 Dec')).toBeTruthy();
  });
});

describe('phone tabs and sort', () => {
  const view = (ipos: ReturnType<typeof getIpos>) => render(<IpoExplorer ipos={ipos} source="live" updatedAt="2026-12-09T00:00:00Z" />);

  it('says nothing is on the calendar when the Upcoming tab is empty', () => {
    view(first({ status: 'recent', ipoDate: daysAgo(5) }));
    fireEvent.click(screen.getByRole('radio', { name: 'Upcoming' }));
    expect(screen.getByText('No listings on the calendar')).toBeTruthy();
  });

  it('opens the Sort sheet and orders by what is chosen', () => {
    const a = { ...getIpos()[0]!, symbol: 'AAA', companyName: 'Aaa Co', status: 'recent' as const, ipoDate: daysAgo(5), valuationUsdM: 100, proceedsUsdM: 900 };
    const b = { ...getIpos()[1]!, symbol: 'BBB', companyName: 'Bbb Co', status: 'recent' as const, ipoDate: daysAgo(6), valuationUsdM: 900, proceedsUsdM: 100 };
    const { container } = view([a, b]);
    const order = () => [...container.querySelectorAll('.md\\:hidden a')].map((n) => (n.textContent?.includes('Aaa') ? 'A' : 'B')).join('');
    fireEvent.click(screen.getByRole('button', { name: 'Sort' }));
    fireEvent.click(screen.getByLabelText('Valuation'));
    expect(order()).toBe('BA');
    fireEvent.click(screen.getByRole('button', { name: 'Sort' }));
    fireEvent.click(screen.getByLabelText('Raised'));
    expect(order()).toBe('AB');
  });
});

describe('phone tabs: what is listed and what is not', () => {
  const view = (ipos: ReturnType<typeof getIpos>) => render(<IpoExplorer ipos={ipos} source="live" updatedAt="2026-12-09T00:00:00Z" />);
  const cards = (c: HTMLElement) => c.querySelectorAll('.md\\:hidden a').length;

  it('puts a priced deal with Upcoming, not Recent: it has not traded', () => {
    const { container } = view(first({ status: 'priced', ipoDate: daysAgo(-3) }));
    expect(cards(container)).toBe(0);
    fireEvent.click(screen.getByRole('radio', { name: 'Upcoming' }));
    expect(cards(container)).toBe(1);
  });

  it('says No listings in this sector, with a way to clear it, and not that nothing has listed', () => {
    const { container } = view(first({ status: 'recent', ipoDate: daysAgo(5), category: 'fintech_tech' }));
    fireEvent.change(screen.getByDisplayValue('All sectors'), { target: { value: 'fintech_tech' } });
    fireEvent.click(screen.getByRole('radio', { name: 'Upcoming' }));
    expect(screen.getByText('No listings in this sector')).toBeTruthy();
    expect(container.textContent).not.toContain('Nothing has listed');
    fireEvent.click(screen.getByRole('button', { name: 'Show all sectors' }));
    expect(screen.queryByText('No listings in this sector')).toBeNull();
  });

  it('keeps a listing older than 90 days behind Show all, and its date on the row', () => {
    const { container } = view(first({ status: 'recent', ipoDate: daysAgo(200) }));
    expect(cards(container)).toBe(0);
    expect(screen.getByText('Nothing confirmed as listed in the last 90 days')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Show all 1' }));
    expect(cards(container)).toBe(1);
    expect(container.textContent).toContain(writtenDay(daysAgo(200)));
  });

  it('names a best return only when it is a number', () => {
    const { container } = view(first({ status: 'recent', ipoDate: daysAgo(5), returnSinceIpoPct: Number.NaN }));
    expect(container.textContent).not.toContain('Best since listing');
  });
});
