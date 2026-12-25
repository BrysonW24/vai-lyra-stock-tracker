// @vitest-environment jsdom
/** Both "If this, then what" pages name the run their counts came from, whether it is today's or not. */
import { cleanup, render } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { count, route } from '@/lib/world-links/__tests__/fixtures';

const { readRoutes } = vi.hoisted(() => ({ readRoutes: vi.fn() }));
vi.mock('next/navigation', () => ({ notFound: () => { throw new Error('not found'); }, useRouter: () => ({ push: vi.fn(), back: vi.fn() }), usePathname: () => '/world/then' }));
vi.mock('@/lib/data', () => ({ getDashboardData: async () => ({}) }));
vi.mock('@/components/AppShell', () => ({ AppShell: ({ children }: { children: ReactNode }) => <>{children}</> }));
vi.mock('@/lib/world-links/read', async (real) => ({ ...(await real<typeof import('@/lib/world-links/read')>()), readRoutes }));

import WorldThenPage from '../page';
import WorldRoutePage from '../[route]/page';

const rows = [route('oil_up', [['FX02', 'down', count(10, 20, 49, 'too_few')]], { cases: 20 })];
const pages = [
  ['the list', () => WorldThenPage()],
  ['one route', () => WorldRoutePage({ params: Promise.resolve({ route: 'oil_up' }), searchParams: Promise.resolve({}) })],
] as const;

beforeEach(() => vi.useFakeTimers({ toFake: ['Date'], now: Date.parse('2026-12-24T21:00:00Z') }));
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe.each(pages)('%s', (_, page) => {
  it('names the day of the run beside who published the figures', async () => {
    readRoutes.mockResolvedValue({ status: 'ok', day: '2026-12-23', rows });
    render(await page());
    expect(document.body.textContent).toMatch(/Counts from the run for 23 Dec 2026 · .+ · Moving together is not causing/);
    expect(document.body.textContent).not.toContain('Waiting on newer sums');
  });

  it('names no day when the counts did not load', async () => {
    readRoutes.mockResolvedValue({ status: 'failed' });
    render(await page());
    expect(document.body.textContent).toContain('Could not load');
    expect(document.body.textContent).not.toContain('Counts from the run');
  });
});
