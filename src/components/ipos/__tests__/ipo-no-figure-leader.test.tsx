// @vitest-environment jsdom
/** A "largest" tile names a company only when it holds the figure it is largest by. */
import type { ReactNode } from 'react';
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { IpoExplorer } from '@/components/ipos/IpoExplorer';
import { getIpos, type IpoCompany } from '@/lib/ipos';

vi.mock('@/components/SourceFavicon', () => ({ SourceFavicon: () => null }));
vi.mock('@/components/RotatingFaces', () => ({ RotatingFaces: ({ faces }: { faces: ReactNode[] }) => <div>{faces}</div> }));
vi.mock('@/components/ipos/IpoDrawer', () => ({ IpoDrawer: () => null }));

afterEach(cleanup);

const row = (symbol: string, figure: number): IpoCompany => ({
  ...getIpos()[0],
  symbol,
  companyName: `${symbol} Systems`,
  category: 'software',
  status: 'upcoming',
  proceedsUsdM: figure,
  valuationUsdM: figure,
});

const text = (ipos: IpoCompany[]) => render(<IpoExplorer ipos={ipos} source="live" updatedAt={null} />).container.textContent ?? '';

describe('largest tiles', () => {
  it('name no company when no figure is held', () => {
    const shown = text([row('AAA', Number.NaN), row('BBB', Number.NaN)]);
    expect(shown).toContain('No raise figures held');
    expect(shown).toContain('No valuations held');
    expect(shown).not.toMatch(/(Largest raise|Biggest ahead)(AAA|BBB)/);
  });

  it('name the company that holds the biggest figure', () => {
    const shown = text([row('AAA', Number.NaN), row('BBB', 500), row('CCC', 90)]);
    expect(shown).toContain('Largest raiseBBB');
    expect(shown).toContain('Biggest aheadBBB');
  });
});
