// @vitest-environment jsdom
/** Row 496: on a build with no live IPO feed, every sample row and tile says it is made up, with a banner on top. */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => '/ipos' }));

import { IpoExplorer } from '@/components/ipos/IpoExplorer';
import { getIpos } from '@/lib/ipos';
import { todayHere } from '@/lib/today-here';

afterEach(cleanup);

describe('IPO page sample marking', () => {
  it('puts a banner on top and a mark on every row and tile of a sample set', () => {
    const ipos = getIpos();
    const { container } = render(<IpoExplorer ipos={ipos} source="sample" updatedAt={null} />);
    expect(container.querySelector('[role="note"]')?.textContent).toContain('example figures, not real listings');
    expect(container.querySelector('h1')?.parentElement?.querySelector('[data-example-mark]')?.textContent).toContain('made-up figures');
    // Every phone card is marked: Recent's first five (the last 90 days), all that have traded after Show all, then every Upcoming card.
    const phoneMarks = () => container.querySelectorAll('.md\\:hidden [data-example-mark]').length;
    const windowStart = new Date(Date.parse(`${todayHere(new Date())}T12:00:00Z`) - 90 * 86_400_000).toISOString().slice(0, 10);
    const traded = ipos.filter((i) => i.status === 'recent');
    const notTraded = ipos.filter((i) => i.status !== 'recent');
    const showAll = (n: number) => { const more = screen.queryByRole('button', { name: `Show all ${n}` }); if (more) fireEvent.click(more); };
    expect(phoneMarks()).toBe(Math.min(5, traded.filter((i) => i.ipoDate >= windowStart).length));
    showAll(traded.length);
    expect(phoneMarks()).toBe(traded.length);
    fireEvent.click(screen.getByRole('radio', { name: 'Upcoming' }));
    expect(phoneMarks()).toBe(Math.min(5, notTraded.length));
    showAll(notTraded.length);
    expect(phoneMarks()).toBe(notTraded.length);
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
