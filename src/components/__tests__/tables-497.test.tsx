// @vitest-environment jsdom
/**
 * Row 497, the rest after #437 and #368:
 * - /ipos (V5B-066): the table was at least 1040px, so at 768 (a 721px box) Return and the columns after it sat
 *   behind a sideways scroll. Below xl, Revenue, Growth, Profit and Sector are left to each company's detail and
 *   a line says so; from xl all eleven show. Company names wrap, never cut. The width itself is measured in a
 *   real browser by tests/e2e/tables-fit-497.e2e.ts.
 * - /portfolio (V5B-068): "split unchecked" stood under By name, By theme and By currency as well as on the line
 *   above them, four times for one holding. It is said once, naming the holding.
 */
import { cleanup, render, within } from '@testing-library/react';
import { createElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => '/ipos' }));

import { IpoExplorer } from '@/components/ipos/IpoExplorer';
import { PortfolioFrame } from '@/components/portfolio/PortfolioFrame';
import { getIpos } from '@/lib/ipos';
import type { PortfolioHolding } from '@/types/scanner';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const classesOf = (el: Element) => (el.getAttribute('class') ?? '').split(/\s+/).filter(Boolean);

describe('the IPO table fits a tablet (row 497)', () => {
  it('has no fixed minimum width and leaves four columns to the detail below xl', () => {
    const { container } = render(<IpoExplorer ipos={getIpos()} source="live" updatedAt="2026-12-09T00:00:00Z" />);
    const table = container.querySelector('[data-ipo-table]') as HTMLTableElement;
    expect(classesOf(table).some((c) => /^min-w-/.test(c))).toBe(false);
    const heads = [...table.querySelectorAll('thead th')];
    const xlOnly = heads.filter((th) => classesOf(th).includes('hidden') && classesOf(th).includes('xl:table-cell')).map((th) => th.textContent);
    expect(xlOnly).toEqual(['Revenue', 'Growth', 'Profit', 'Sector']);
    // Each body row hides the same four cells, so the columns line up.
    for (const row of table.querySelectorAll('tbody tr')) {
      expect([...row.children].filter((td) => classesOf(td).includes('xl:table-cell')).length).toBe(4);
    }
    const note = within(container).getByText(/Revenue, growth, profit and sector are in each company's detail/);
    expect(classesOf(note)).toEqual(expect.arrayContaining(['md:block', 'xl:hidden']));
  });

  it('wraps company names instead of cutting them', () => {
    const { container } = render(<IpoExplorer ipos={getIpos()} source="live" updatedAt="2026-12-09T00:00:00Z" />);
    const table = container.querySelector('[data-ipo-table]') as HTMLTableElement;
    for (const el of table.querySelectorAll('*')) expect(classesOf(el).some((c) => /truncate|line-clamp/.test(c)), el.textContent ?? '').toBe(false);
  });
});

describe('the portfolio as a whole says "split unchecked" once (row 497)', () => {
  const holding = (symbol: string, splitCheck?: 'failed'): PortfolioHolding =>
    ({ symbol, companyName: symbol, category: 'ai_infrastructure', quantity: 10, averageBuyPrice: 100, currentPrice: 120, marketValue: 1200, costBasis: 1000, unrealisedPnl: 200, unrealisedPnlPct: 20, portfolioWeight: 50, currency: 'AUD', splitCheck, themes: ['AI'] }) as unknown as PortfolioHolding;

  it('names the holding on one line and nowhere under the three headings', async () => {
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ audPerUsd: 1.5, rateSession: '2026-12-04', indices: { USD: null, AUD: null } })));
    const view = render(createElement(PortfolioFrame, { holdings: [holding('CBA.AX', 'failed'), holding('BHP.AX')] }));
    await view.findByText('By name');
    const text = view.container.textContent ?? '';
    expect(text.match(/split unchecked/gi)?.length).toBe(1);
    expect(text).toContain('split unchecked for CBA.AX, so this may be off');
    expect(text).not.toContain('BHP.AX, so this');
  });
});
