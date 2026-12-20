// @vitest-environment jsdom
/** On a phone the old calendar card header, the dash note and the sector menu are gone; the sector choice is in the Sort sheet. */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => '/ipos' }));

import { IpoExplorer } from '@/components/ipos/IpoExplorer';
import { getIpos } from '@/lib/ipos';

afterEach(cleanup);

describe('/ipos on a phone', () => {
  it('hides the table-only pieces from a phone (they stay for the table)', () => {
    const { container } = render(<IpoExplorer ipos={getIpos()} source="live" updatedAt="2026-12-09T00:00:00Z" />);
    expect(screen.getByText('IPO calendar').className).toContain('max-md:hidden');
    expect(screen.getByTestId('dash-note').className).toContain('max-md:hidden');
    const sector = [...container.querySelectorAll('select')].find((s) => s.textContent?.includes('All sectors'));
    expect(sector?.className).toContain('max-md:hidden');
  });
  it('puts the sector choice in the Sort sheet and filters by it', () => {
    render(<IpoExplorer ipos={getIpos()} source="live" updatedAt="2026-12-09T00:00:00Z" />);
    fireEvent.click(screen.getByRole('button', { name: 'Sort' }));
    expect(screen.getByRole('dialog').textContent).toContain('Sector');
    fireEvent.click(screen.getByRole('radio', { name: 'Semiconductor' }));
    expect(screen.getByRole('button', { name: /Sort, Semiconductor only/ })).toBeTruthy();
  });
});

describe('/ipos as explore-ipos.html draws it', () => {
  const ipos = getIpos();
  const after = (a: Element | null, b: Element | null) => Boolean(a && b && a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

  it('opens on the title and the sub, with no method line over the phone list', () => {
    const { container } = render(<IpoExplorer ipos={ipos} source="live" updatedAt="2026-12-09T00:00:00Z" />);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('New listings');
    expect(screen.getByText('Recent and coming listings')).toBeTruthy();
    // The table's head, order words and all, is the table's alone.
    const head = container.querySelector('[data-ipo-table]')?.closest('section')?.firstElementChild;
    expect(head?.className).toContain('max-md:hidden');
  });

  it('puts Sort and Show all side by side under the list, then the Summary row, then the source line', () => {
    const { container } = render(<IpoExplorer ipos={ipos} source="live" updatedAt="2026-12-09T00:00:00Z" />);
    const sort = screen.getByRole('button', { name: 'Sort' });
    const more = screen.getByRole('button', { name: /^Show all \d+$/ });
    expect(sort.parentElement).toBe(more.parentElement);
    expect(sort.parentElement?.className).toContain('grid-cols-2');
    const list = container.querySelector('.md\\:hidden.divide-y');
    expect(after(list, sort)).toBe(true);
    const summary = screen.getByText(/^Listing summary · /).closest('details');
    expect(after(sort, summary)).toBe(true);
    const source = screen.getByRole('link', { name: 'How it works' }).closest('p');
    expect(source?.textContent).toMatch(/^Finnhub IPO calendar, read 9 Dec( 2026)? · How it works$/);
    expect(after(summary, source)).toBe(true);
    // With every listing shown, Sort stands alone.
    fireEvent.click(more);
    expect(screen.getByRole('button', { name: 'Sort' }).parentElement?.className).not.toContain('grid-cols-2');
  });

  it('says in the Sort sheet that returns are not tracked when none is held', () => {
    render(<IpoExplorer ipos={ipos.map((ipo) => ({ ...ipo, returnSinceIpoPct: undefined }))} source="live" updatedAt="2026-12-09T00:00:00Z" />);
    fireEvent.click(screen.getByRole('button', { name: 'Sort' }));
    expect(screen.getByRole('dialog').textContent).toContain('Returns since listing are not tracked yet, so there is no return to sort by.');
  });

  it('keeps listings the calendar never confirmed behind one row that opens', () => {
    const ghost = { ...ipos[0], symbol: 'GHOST', companyName: 'Ghost Systems', status: 'unconfirmed' as const, ipoDate: '2026-07-31' };
    const { container } = render(<IpoExplorer ipos={[...ipos, ghost]} source="live" updatedAt="2026-12-09T00:00:00Z" />);
    const group = container.querySelector('[aria-label="Not confirmed listings"]');
    const opener = group?.querySelector('details');
    expect(opener?.open).toBe(false);
    expect(opener?.querySelector('summary')?.textContent).toContain('Not confirmed');
    expect(opener?.querySelector('summary')?.textContent).toContain('1 past listing the calendar has not confirmed');
    expect(group?.textContent).toContain('Expected 31 Jul 2026, not confirmed');
  });

  it('draws no Finnhub source line under a sample set', () => {
    render(<IpoExplorer ipos={ipos} source="sample" updatedAt={null} />);
    expect(screen.queryByText(/^Finnhub IPO calendar/)).toBeNull();
  });
});
