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
