// @vitest-environment jsdom
/** Row 496: on a build with no live IPO feed, every sample row and tile says it is made up, with a banner on top. */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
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
    // Every tile is marked, and so is every phone card: the first five of Recent before Show all, all of Recent after it, then Upcoming.
    const phoneMarks = () => container.querySelectorAll('.md\\:hidden [data-example-mark]').length;
    const recent = ipos.filter((i) => i.status !== 'upcoming').length;
    const upcoming = ipos.length - recent;
    expect(phoneMarks()).toBe(Math.min(5, recent));
    fireEvent.click(screen.getByRole('button', { name: `Show all ${recent}` }));
    expect(phoneMarks()).toBe(recent);
    fireEvent.click(screen.getByRole('radio', { name: 'Upcoming' }));
    expect(phoneMarks()).toBe(Math.min(5, upcoming));
    // every listing is also marked in the table, whichever tab the phone shows
    expect(container.querySelectorAll('[data-ipo-table] [data-example-mark]').length).toBeGreaterThanOrEqual(ipos.length);
    expect(container.textContent).toContain('Example, made-up figures');
  });

  it('draws no sample marks on live data', () => {
    const { container } = render(<IpoExplorer ipos={getIpos()} source="live" updatedAt="2026-12-09T00:00:00Z" />);
    expect(container.querySelector('[role="note"]')).toBeNull();
    expect(container.querySelector('h1')?.parentElement?.querySelector('[data-example-mark]')).toBeNull();
    expect(container.querySelectorAll('[data-example-mark]')).toHaveLength(0);
  });
});
