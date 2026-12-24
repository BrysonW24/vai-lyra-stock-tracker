// @vitest-environment jsdom
/** Row 390: unknown valuation is empty, not "$0.0B"; the top row is the largest KNOWN valuation; "profitable" is only counted where profit is known. */
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => '/ipos' }));

import { IpoExplorer } from '@/components/ipos/IpoExplorer';
import { getIpos } from '@/lib/ipos';
import type { IpoCompany } from '@/lib/ipos';

afterEach(cleanup);
const base = getIpos()[0];
const ipo = (over: Partial<IpoCompany>): IpoCompany => ({ ...base, profitable: false, netIncomeUsdM: undefined, ...over });

describe('IPO page unknown values', () => {
  it('shows no top valuation when none is known: no $0.0B and no arbitrary top row', () => {
    const rows = [ipo({ symbol: 'AAA', companyName: 'Alpha Co', valuationUsdM: Number.NaN }), ipo({ symbol: 'BBB', companyName: 'Beta Co', valuationUsdM: Number.NaN })];
    const { container } = render(<IpoExplorer ipos={rows} source="live" updatedAt="2026-12-10T00:00:00Z" />);
    expect(container.textContent).not.toContain('$0.0B');
    expect(container.textContent).not.toMatch(/Top valuation|Who it is|Median size/);  // no empty row, and no Alpha or Beta in it
  });

  it('picks the largest known valuation as the top row', () => {
    const rows = [ipo({ symbol: 'AAA', companyName: 'Alpha Co', valuationUsdM: Number.NaN }), ipo({ symbol: 'BBB', companyName: 'Beta Co', valuationUsdM: 9000 }), ipo({ symbol: 'CCC', companyName: 'Gamma Co', valuationUsdM: 2000 })];
    const { container } = render(<IpoExplorer ipos={rows} source="live" updatedAt="2026-12-10T00:00:00Z" />);
    expect(container.textContent).toContain('$9.0B');
  });

  it('does not count a name with no profit figures as "not profitable"', () => {
    const rows = [ipo({ symbol: 'AAA' }), ipo({ symbol: 'BBB' })];
    const { container } = render(<IpoExplorer ipos={rows} source="live" updatedAt="2026-12-10T00:00:00Z" />);
    expect(container.querySelector('details section.grid')?.textContent).not.toMatch(/Profitable|Pre-profit/);
  });
});
