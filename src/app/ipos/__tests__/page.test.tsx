// @vitest-environment jsdom
/** With nothing synced the page says so; it draws no tiles of zeros and no sample companies. */
import { cleanup, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const getIposLive = vi.fn();
vi.mock('@/lib/ipos-live', () => ({ getIposLive: () => getIposLive() }));
vi.mock('@/lib/data', () => ({ getDashboardData: async () => ({}) }));
vi.mock('@/components/AppShell', () => ({ AppShell: ({ children }: { children: ReactNode }) => <>{children}</> }));
vi.mock('@/components/ipos/IpoExplorer', () => ({ IpoExplorer: () => <p>explorer</p> }));

import IposPage from '@/app/ipos/page';

afterEach(cleanup);

describe('/ipos with an empty live table', () => {
  it('reads as nothing synced yet, not as an error', async () => {
    getIposLive.mockResolvedValue({ ipos: [], source: 'stale', updatedAt: null });
    render(await IposPage());
    expect(screen.getByText(/No IPO listings yet/)).toBeTruthy();
    expect(screen.queryByText('explorer')).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('reads as unavailable when the read failed', async () => {
    getIposLive.mockResolvedValue({ ipos: [], source: 'unavailable', updatedAt: null });
    render(await IposPage());
    expect(screen.getByText('Data unavailable')).toBeTruthy();
  });
});
