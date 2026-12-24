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

  it('is not a dead end: it links back to Calendar, and claims no check time it does not have (V4-057)', async () => {
    getIposLive.mockResolvedValue({ ipos: [], source: 'stale', updatedAt: null });
    render(await IposPage());
    expect(screen.getByRole('link', { name: 'Back to Calendar' }).getAttribute('href')).toBe('/calendar');
    expect(screen.queryByText(/Last checked/)).toBeNull();
  });

  it('says when the feed was last checked when that time is known', async () => {
    getIposLive.mockResolvedValue({ ipos: [], source: 'stale', updatedAt: new Date(Date.now() - 2 * 3600_000).toISOString() });
    render(await IposPage());
    expect(screen.getByText(/Last checked .+\./)).toBeTruthy();
  });

  it('reads as unavailable when the read failed', async () => {
    getIposLive.mockResolvedValue({ ipos: [], source: 'unavailable', updatedAt: null });
    render(await IposPage());
    expect(screen.getByText('Data unavailable')).toBeTruthy();
  });

  it('says the failed read in the render\'s words, with Try again and no listing in its place', async () => {
    getIposLive.mockResolvedValue({ ipos: [], source: 'unavailable', updatedAt: null });
    render(await IposPage());
    const frame = screen.getByRole('region', { name: 'Data unavailable' });
    expect(frame.textContent!.replace(/\s+/g, ' ')).toContain('Lyra could not read the IPO calendar. Nothing is shown in its place.');
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
    expect(screen.queryByText('explorer')).toBeNull();
    expect(screen.getByRole('heading', { name: 'New listings' })).toBeTruthy();
  });
});
