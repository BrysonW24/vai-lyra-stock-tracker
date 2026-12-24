// @vitest-environment jsdom
/** "Not running here" has no run to log, so it offers no run-log link; the other empty states keep it. */
import { cleanup, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const q = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
vi.mock('@/lib/emerging-winner/load', () => ({ loadEmergingWinnerQueue: async () => q.value }));
vi.mock('@/lib/data', () => ({ getDashboardData: async () => ({ signals: [], tickers: [] }) }));
vi.mock('@/components/AppShell', () => ({ AppShell: ({ children }: { children: ReactNode }) => <>{children}</> }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock('next/link', () => ({ default: ({ href, children }: { href: string; children: ReactNode }) => <a href={href}>{children}</a> }));

import Page from '@/app/emerging-winners/page';

afterEach(cleanup);
const empty = { queue: [], generated_at: null, engine_version: '', demo: false };

describe('/emerging-winners empty states', () => {
  it('drops the run-log link when the model is not switched on here', async () => {
    q.value = { ...empty, demo: true };
    render(await Page());
    expect(screen.getByText('Not running here')).toBeTruthy();
    expect(screen.queryByText(/run log/)).toBeNull();
  });
  it('keeps it when there is no run yet', async () => {
    q.value = { ...empty, empty: { reason: 'no_run' } };
    render(await Page());
    expect(screen.getByText(/run log/)).toBeTruthy();
  });
  it('says a failed read in the render\'s words under the page\'s own heading and line, with Try again and no list', async () => {
    q.value = { ...empty, unavailable: true };
    render(await Page());
    expect(screen.getByRole('heading', { name: 'Rising names' })).toBeTruthy();
    expect(screen.getByText('Small companies that resemble past winners')).toBeTruthy();
    const frame = screen.getByRole('region', { name: 'Data unavailable' });
    expect(frame.textContent!.replace(/\s+/g, ' ')).toContain('Lyra could not read the Emerging Winner run. Nothing is shown in its place.');
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
    expect(screen.queryByText('Not running here')).toBeNull();
    expect(screen.queryByText(/Ranked in this run|run log/)).toBeNull();
  });
});
