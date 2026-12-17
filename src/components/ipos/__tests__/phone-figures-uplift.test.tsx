// @vitest-environment jsdom
/** A phone listing prints only the figures Lyra has: each missing one is left out, never shown as a dash. */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => '/ipos' }));

import { IpoExplorer } from '@/components/ipos/IpoExplorer';
import { getIpos } from '@/lib/ipos';

afterEach(cleanup);

const first = (patch: Record<string, unknown>) => [{ ...getIpos()[0]!, status: 'recent', valuationUsdM: Number.NaN, proceedsUsdM: Number.NaN, returnSinceIpoPct: undefined, ...patch }] as ReturnType<typeof getIpos>;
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
    view(first({ status: 'recent' }));
    fireEvent.click(screen.getByRole('radio', { name: 'Upcoming' }));
    expect(screen.getByText('No listings on the calendar')).toBeTruthy();
  });

  it('opens the Sort sheet and orders by what is chosen', () => {
    const a = { ...getIpos()[0]!, symbol: 'AAA', companyName: 'Aaa Co', status: 'recent' as const, valuationUsdM: 100, proceedsUsdM: 900 };
    const b = { ...getIpos()[1]!, symbol: 'BBB', companyName: 'Bbb Co', status: 'recent' as const, valuationUsdM: 900, proceedsUsdM: 100 };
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
