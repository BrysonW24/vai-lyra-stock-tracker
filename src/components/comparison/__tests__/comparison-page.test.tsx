// @vitest-environment jsdom
/**
 * /comparison as the server builds it: the page for a visitor, and explore-comparison.html's third
 * frame when the scan could not be read.
 */
import { cleanup, render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: () => {}, push: () => {} }), usePathname: () => '/comparison' }));
vi.mock('next/link', () => ({ default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => <a href={href} {...rest}>{children}</a> }));
vi.mock('@/lib/data', () => ({ getDashboardData: vi.fn() }));
vi.mock('@/components/AppShell', () => ({ AppShell: ({ children }: { children: ReactNode }) => <>{children}</> }));

import ComparisonPage from '@/app/comparison/page';
import { getDashboardData } from '@/lib/data';
import { demoDashboardData } from '@/lib/demo-data';
import type { DashboardData } from '@/types/scanner';

beforeEach(() => installMemoryStorage());
afterEach(cleanup);

/** What Production hands a visitor: mode supabase and an empty portfolio. */
const visitor = (over: Partial<DashboardData> = {}): DashboardData => ({ ...demoDashboardData, mode: 'supabase', portfolio: [], ...over });

describe('/comparison', () => {
  it('asks a visitor with no holdings to pick two names', async () => {
    vi.mocked(getDashboardData).mockResolvedValue(visitor());
    render(await ComparisonPage());
    expect(screen.getByText('Up to six names, side by side')).toBeTruthy();
    expect(screen.getByText('Pick two names to compare.')).toBeTruthy();
    expect(screen.getByLabelText('Add a name')).toBeTruthy();
  });

  it('says the page did not load when the scan could not be read: no field, no "pick two", Try again', async () => {
    // A failed live read: mode stays supabase, the lists are empty and `unavailable` is set.
    vi.mocked(getDashboardData).mockResolvedValue(visitor({ signals: [], tickers: [], unavailable: true }));
    render(await ComparisonPage());
    expect(screen.getByText('Could not load')).toBeTruthy();
    expect(within(screen.getByRole('alert')).getByText('This page did not load.')).toBeTruthy();
    expect(within(screen.getByRole('alert')).getByText('Nothing is shown rather than something out of date.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
    expect(screen.queryByLabelText('Add a name')).toBeNull();
    expect(screen.queryByText('Pick two names to compare.')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Use my portfolio' })).toBeNull();
  });
});
