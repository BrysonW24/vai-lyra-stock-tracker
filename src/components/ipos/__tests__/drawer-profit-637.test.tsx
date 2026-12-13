// @vitest-environment jsdom
import type { ReactNode } from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { IpoDrawer } from '@/components/ipos/IpoDrawer';
import { getIpos, type IpoCompany } from '@/lib/ipos';

vi.mock('@/components/SourceFavicon', () => ({ SourceFavicon: () => null }));
vi.mock('@/components/DetailDrawer', () => ({ DetailDrawer: ({ children }: { children: ReactNode }) => <div>{children}</div> }));

afterEach(cleanup);

/** Row 637: a company with no profit figures is not "Not yet" profitable. */
describe('IPO drawer profit', () => {
  const read = (over: Partial<IpoCompany>) => {
    render(<IpoDrawer ipo={{ ...getIpos()[0], profitable: false, netIncomeUsdM: undefined, ...over }} source="live" onClose={() => {}} />);
    return screen.getByText('Profitable').nextElementSibling?.textContent;
  };

  it('says n/a when there is no figure', () => {
    expect(read({})).toBe('n/a');
  });

  it('says Not yet for a known loss and Yes for a known profit', () => {
    expect(read({ netIncomeUsdM: -12 })).toBe('Not yet');
    cleanup();
    expect(read({ netIncomeUsdM: 12 })).toBe('Yes');
  });
});
