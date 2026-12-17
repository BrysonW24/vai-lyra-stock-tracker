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

  it('is still shown, under Not confirmed, with "Expected 2026-07-31, not confirmed"', () => {
    render(<IpoExplorer ipos={[ghost]} source="live" updatedAt={null} />);
    expect(screen.getByText('Not confirmed')).toBeTruthy();
    expect(screen.getByText(/Expected 2026-07-31, not confirmed/)).toBeTruthy();
  });
});
