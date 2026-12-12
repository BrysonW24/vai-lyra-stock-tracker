// @vitest-environment jsdom
/**
 * Row 497 (V5B-061): at 768px the whole Strategy Lab slid sideways. The matches table is 1,100px
 * wide and sat in a one-column grid whose column was `auto`, so the table set the page's width
 * (1,121px in a 768px window). The column is now minmax(0,1fr) and the table scrolls in its box.
 */
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), usePathname: () => '/strategy-lab', useSearchParams: () => new URLSearchParams() }));

import { StrategyLab } from '@/components/strategy/StrategyLab';
import { demoDashboardData } from '@/lib/demo-data';

afterEach(cleanup);

const classesOf = (el: Element | null | undefined) => (el?.getAttribute('class') ?? '').split(/\s+/).filter(Boolean);

describe('Strategy Lab on a tablet', () => {
  it('keeps the ticker and action visible inside the wide matches table', () => {
    const { container } = render(<StrategyLab signals={demoDashboardData.signals} />);
    const table = container.querySelector('table')!;
    const headings = table.querySelectorAll('thead th');
    expect(headings[0].textContent).toBe('Ticker');
    expect(headings[headings.length - 1].textContent).toBe('Action');
    expect(classesOf(headings[0])).toContain('left-0');
    expect(classesOf(headings[headings.length - 1])).toContain('right-0');
    const firstRow = table.querySelector('tbody tr')!;
    const cells = firstRow.querySelectorAll('td');
    expect(classesOf(cells[0])).toContain('left-0');
    expect(classesOf(cells[cells.length - 1])).toContain('right-0');
  });
  it('keeps the wide matches table inside its own scroll box, so the page cannot be wider than the screen', () => {
    const { container } = render(<StrategyLab signals={demoDashboardData.signals} />);
    const table = container.querySelector('table');
    expect(table, 'the matches table').toBeTruthy();
    expect(classesOf(table)).toContain('min-w-[1100px]');
    // The table's own box scrolls sideways.
    expect(classesOf(table?.parentElement)).toContain('overflow-x-auto');
    // Every box between the table and the page may be narrower than what it holds.
    const grid = table?.closest('.grid');
    expect(classesOf(grid)).toEqual(expect.arrayContaining(['grid-cols-[minmax(0,1fr)]', 'lg:grid-cols-[300px_minmax(0,1fr)]']));
    const columns = [...(grid?.children ?? [])];
    expect(columns).toHaveLength(2);
    for (const column of columns) expect(classesOf(column)).toContain('min-w-0');
    expect(columns[1].contains(table as Element)).toBe(true);
  });
});
