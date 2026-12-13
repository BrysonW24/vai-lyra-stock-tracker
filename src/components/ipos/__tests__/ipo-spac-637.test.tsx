// @vitest-environment jsdom
import type { ReactNode } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { IpoExplorer } from '@/components/ipos/IpoExplorer';
import { getIpos, isSpacUnit, type IpoCompany } from '@/lib/ipos';

vi.mock('@/components/SourceFavicon', () => ({ SourceFavicon: () => null }));
vi.mock('@/components/RotatingFaces', () => ({ RotatingFaces: ({ faces }: { faces: ReactNode[] }) => <div>{faces}</div> }));
vi.mock('@/components/ipos/IpoDrawer', () => ({ IpoDrawer: () => null }));

afterEach(cleanup);

const blank = (symbol: string, name: string): IpoCompany => ({
  ...getIpos()[0],
  symbol,
  companyName: name,
  category: 'uncategorised',
  status: 'upcoming',
  proceedsUsdM: Number.NaN,
  valuationUsdM: Number.NaN,
  profitable: false,
  netIncomeUsdM: undefined,
  revenueTtmUsdM: undefined,
  revenueGrowthPct: undefined,
  returnSinceIpoPct: undefined,
});
const real = (symbol: string): IpoCompany => ({ ...getIpos()[0], symbol, companyName: `${symbol} Systems`, category: 'software' });

describe('the IPO page does not dress blank shells as companies (row 637)', () => {
  const spacs = [blank('JUDYU', 'Judy Acquisition Corp'), blank('FBLLU', 'FBLL Holdings'), blank('RACV', 'Race Acquisition Corp')];

  it('recognises a blank SPAC unit and not a real company', () => {
    expect(isSpacUnit(blank('JUDYU', 'Judy Capital Acquisition Corp'))).toBe(true);
    expect(isSpacUnit(blank('FBLLU', 'FBLL Holdings'))).toBe(true);
    expect(isSpacUnit(real('ACME'))).toBe(false);
  });

  it('marks each SPAC unit and lists real companies first', () => {
    const { container } = render(<IpoExplorer ipos={[...spacs, real('ACME')]} source="live" updatedAt={null} />);
    expect(container.querySelectorAll('[data-spac-mark]').length).toBeGreaterThanOrEqual(3);
    const rows = [...container.querySelectorAll('tbody tr')].map((tr) => tr.textContent ?? '');
    expect(rows[0]).toContain('ACME');
  });

  it('sorts raw valuation with unknown figures last while SPAC units stay after companies', () => {
    const ipos = [
      { ...real('BIG'), valuationUsdM: 1200 },
      { ...real('SMALL'), valuationUsdM: 80 },
      { ...real('UNKNOWN'), valuationUsdM: Number.NaN },
      { ...blank('JUDYU', 'Judy Acquisition Corp'), valuationUsdM: 5000 },
    ];
    const { container } = render(<IpoExplorer ipos={ipos} source="live" updatedAt={null} />);
    fireEvent.click(screen.getByRole('button', { name: /Sort by Valuation/ }));
    const symbols = () => [...container.querySelectorAll('tbody tr')].map((row) => row.textContent ?? '');
    expect(symbols().map((row) => ['BIG', 'SMALL', 'UNKNOWN', 'JUDYU'].find((symbol) => row.includes(symbol)))).toEqual(['SMALL', 'BIG', 'UNKNOWN', 'JUDYU']);
    fireEvent.click(screen.getByRole('button', { name: /Sort by Valuation/ }));
    expect(symbols().map((row) => ['BIG', 'SMALL', 'UNKNOWN', 'JUDYU'].find((symbol) => row.includes(symbol)))).toEqual(['BIG', 'SMALL', 'UNKNOWN', 'JUDYU']);
  });

  it('counts missing profit as not available, not zero, and does not say 1 sectors', () => {
    const { container } = render(<IpoExplorer ipos={spacs} source="live" updatedAt={null} />);
    expect(container.textContent).toContain('Not available - no profit figures yet');
    expect(container.textContent).not.toMatch(/Pre-profit\s*0/i);
    expect(container.textContent).not.toMatch(/Profitable\s*0/);
    expect(container.textContent).toContain('Profitable-No profit figures in this set');
    expect(container.textContent).not.toMatch(/\b1 sectors/);
    expect(container.textContent).toContain('No sector data yet');
    expect(container.textContent).toContain('3 are SPAC units');
  });

  it('says once what a dash means', () => {
    const { getAllByTestId } = render(<IpoExplorer ipos={spacs} source="live" updatedAt={null} />);
    expect(getAllByTestId('dash-note')).toHaveLength(1);
    expect(getAllByTestId('dash-note')[0].textContent).toContain('not zero');
  });

  it('offers only the sectors that have a deal', () => {
    const { container } = render(<IpoExplorer ipos={[real('ACME'), ...spacs]} source="live" updatedAt={null} />);
    const sector = [...container.querySelectorAll('select')].find((s) => s.textContent?.includes('All sectors')) as HTMLSelectElement;
    expect([...sector.options].map((o) => o.textContent)).toEqual(['All sectors', 'Software', 'Not categorised']);
  });
});
