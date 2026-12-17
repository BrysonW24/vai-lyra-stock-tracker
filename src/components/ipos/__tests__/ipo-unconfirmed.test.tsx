// @vitest-environment jsdom
/** A past listing the provider never confirmed is neither Upcoming nor Recent, and says so on its row. */
import type { ReactNode } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { IpoExplorer } from '@/components/ipos/IpoExplorer';
import { getIpos, type IpoCompany } from '@/lib/ipos';

vi.mock('@/components/SourceFavicon', () => ({ SourceFavicon: () => null }));
vi.mock('@/components/RotatingFaces', () => ({ RotatingFaces: ({ faces }: { faces: ReactNode[] }) => <div>{faces}</div> }));
vi.mock('@/components/ipos/IpoDrawer', () => ({ IpoDrawer: () => null }));

afterEach(cleanup);

const ghost: IpoCompany = { ...getIpos()[0], symbol: 'GHOST', companyName: 'Ghost Systems', status: 'unconfirmed', ipoDate: '2026-07-31' };

describe('an unconfirmed listing', () => {
  it('is not under Upcoming and is not counted as listed', () => {
    render(<IpoExplorer ipos={[ghost]} source="live" updatedAt={null} />);
    fireEvent.click(screen.getAllByText('Upcoming').find((e) => e.closest('[role]'))!);
    expect(screen.queryByText(/GHOST ·/)).toBeNull();
    fireEvent.click(screen.getAllByText('Recent').find((e) => e.closest('[role]'))!);
    expect(screen.queryByText('Listed in the last 90 days')).toBeNull();
  });

  it('reads "Not confirmed" on the badge, never "unconfirmed"', () => {
    const { container } = render(<IpoExplorer ipos={[ghost]} source="live" updatedAt={null} />);
    expect(container.textContent).toContain('Not confirmed');
    expect(container.textContent?.toLowerCase()).not.toContain('unconfirmed');
  });

  it('is still shown, under Not confirmed, with "Expected 31 Jul 2026, not confirmed"', () => {
    render(<IpoExplorer ipos={[ghost]} source="live" updatedAt={null} />);
    expect(screen.getAllByText('Not confirmed').length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Expected 31 Jul 2026, not confirmed/).length).toBeGreaterThan(0);
    // The phone's own list writes the day out too.
    expect(document.querySelector('[aria-label="Not confirmed listings"]')?.textContent).toContain('Expected 31 Jul 2026, not confirmed');
  });
});
