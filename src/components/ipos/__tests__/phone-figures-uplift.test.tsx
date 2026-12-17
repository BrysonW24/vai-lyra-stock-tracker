// @vitest-environment jsdom
/** A phone listing prints only the figures Lyra has: each missing one is left out, never shown as a dash. */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => '/ipos' }));

import { IpoExplorer } from '@/components/ipos/IpoExplorer';
import { getIpos } from '@/lib/ipos';
import { writtenDay } from '@/lib/local-day';

afterEach(cleanup);

const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);
const first = (patch: Record<string, unknown>) => [{ ...getIpos()[0]!, status: 'recent', ipoDate: daysAgo(5), valuationUsdM: Number.NaN, proceedsUsdM: Number.NaN, returnSinceIpoPct: undefined, ...patch }] as ReturnType<typeof getIpos>;
const line = (ipos: ReturnType<typeof getIpos>) => {
  const { container } = render(<IpoExplorer ipos={ipos} source="live" updatedAt="2026-12-09T00:00:00Z" />);
  return container.querySelector('.md\\:hidden button p.mt-2')?.textContent ?? null;
};

describe('phone listing figures', () => {
  it('prints no line when there are no figures', () => expect(line(first({}))).toBeNull());
  it('prints only the return when that is all there is', () => expect(line(first({ returnSinceIpoPct: 12.5 }))).toBe('+12.5%'));
  it('prints the figures it has, in order, with no dashes', () => {
    const text = line(first({ proceedsUsdM: 1200, returnSinceIpoPct: -3 }));
    expect(text).toMatch(/^Raised .+ · -3\.0%$/);
    expect(text).not.toContain('Val');
    expect(text).not.toMatch(/ - /);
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
    const order = () => [...container.querySelectorAll('.md\\:hidden button')].map((n) => (n.textContent?.includes('Aaa') ? 'A' : 'B')).join('');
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
  const cards = (c: HTMLElement) => c.querySelectorAll('.md\\:hidden button').length;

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
