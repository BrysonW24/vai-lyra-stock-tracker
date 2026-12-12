// @vitest-environment jsdom
/** Row 496: on a build with no live IPO feed, every sample row and tile says it is made up, with a banner on top. */
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => '/ipos' }));

import { IpoExplorer } from '@/components/ipos/IpoExplorer';
import { getIpos } from '@/lib/ipos';

afterEach(cleanup);

describe('IPO page sample marking', () => {
  it('puts a banner on top and a mark on every row and tile of a sample set', () => {
    const ipos = getIpos();
    const { container } = render(<IpoExplorer ipos={ipos} source="sample" updatedAt={null} />);
    expect(container.querySelector('[role="note"]')?.textContent).toContain('example figures, not real listings');
    expect(container.querySelector('h1')?.parentElement?.querySelector('[data-example-mark]')?.textContent).toContain('made-up figures');
    const marks = container.querySelectorAll('[data-example-mark]').length;
    // each row is drawn twice (table and phone card) and every tile is marked
    expect(marks).toBeGreaterThanOrEqual(ipos.length * 2);
    expect(container.textContent).toContain('Example, made-up figures');
  });

  it('draws no sample marks on live data', () => {
    const { container } = render(<IpoExplorer ipos={getIpos()} source="live" updatedAt="2026-12-09T00:00:00Z" />);
    expect(container.querySelector('[role="note"]')).toBeNull();
    expect(container.querySelector('h1')?.parentElement?.querySelector('[data-example-mark]')).toBeNull();
    expect(container.querySelectorAll('[data-example-mark]')).toHaveLength(0);
  });
});
