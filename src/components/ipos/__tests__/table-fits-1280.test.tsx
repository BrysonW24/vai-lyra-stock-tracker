// @vitest-environment jsdom
/**
 * Walk of 20 Dec at 1280: with the shell's one 1120px page column, the /ipos table (eleven columns from xl) was too wide
 * for its 1070px box and squeezed the company names. Its cells and headings take 8px a side from xl, not 12 (checked in
 * the browser at 1280: nothing clipped, no sideways scroll, all eleven columns).
 */
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => '/ipos' }));

import { IpoExplorer } from '@/components/ipos/IpoExplorer';
import { getIpos } from '@/lib/ipos';

afterEach(cleanup);

describe('the /ipos table at 1280', () => {
  it('pads every cell and heading 8px a side from xl, so the eleven columns fit one page width', () => {
    const { container } = render(<IpoExplorer ipos={getIpos()} source="live" updatedAt="2026-12-09T00:00:00Z" />);
    const table = container.querySelector('[data-ipo-table]')!;
    const cells = [...table.querySelectorAll('th, td')];
    expect(cells.length).toBeGreaterThan(11);
    for (const cell of cells) {
      const classes = (cell.getAttribute('class') ?? '') + ' ' + (cell.querySelector('[class*="px-"]')?.getAttribute('class') ?? '');
      expect(classes).not.toContain('xl:px-3');
    }
    expect(table.querySelectorAll('thead th').length).toBe(11);
  });
});
