// @vitest-environment jsdom
/**
 * Row 539 (V6-015): /plan with only sample names listed no symbol and said nothing about why. It now
 * says why above the empty picker. /plan and /saved had no render test; these render both pages with
 * a book of sample names, of no names, and of a live one, and read what they draw.
 */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { demoDashboardData } from '@/lib/demo-data';
import type { DashboardData } from '@/types/scanner';
import { installMemoryStorage } from '../../../tests/setup/memory-storage';

const book = vi.hoisted(() => ({ data: null as unknown as DashboardData }));
vi.mock('@/lib/data', () => ({ getDashboardData: async () => book.data }));
vi.mock('@/lib/ai/user-context', () => ({ getUserConstraints: async () => null }));
vi.mock('@/lib/trading/paper-account-repo', () => ({ getPaperAccountSummaryAuthAware: async () => null }));
vi.mock('@/components/AppShell', () => ({ AppShell: ({ children }: { children: ReactNode }) => <main>{children}</main> }));
vi.mock('@/components/TickerLogo', () => ({ TickerLogo: () => null }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }), usePathname: () => '/plan' }));

import PlanPage from '@/app/plan/page';
import SavedPage from '@/app/saved/page';

const [first, second] = demoDashboardData.signals;
const live = { ...first, symbol: 'LIVE1', companyName: 'Live One', close: 40, score: 61, sample: false };
const sample = { ...second, symbol: 'SAMP1', companyName: 'Sample One', close: 25, score: 48, sample: true };
const withSignals = (signals: DashboardData['signals']): DashboardData => ({ ...demoDashboardData, mode: 'solo', signals, portfolio: [], watchlist: [] });

beforeEach(() => {
  installMemoryStorage();
  vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 200 })));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('/plan', () => {
  it('says why the list is empty when every name is a sample', async () => {
    book.data = withSignals([sample]);
    const { container } = render(await PlanPage());
    expect(container.querySelector('[data-plan-empty]')?.textContent).toBe(
      'No names to plan from yet. Every name on screen is sample data, and a sample price is not a price to size a trade from.',
    );
    expect(screen.getByRole('status')).toBeTruthy();
    expect(container.querySelector('option[value="SAMP1"]')).toBeNull();
  });

  it('says why when no name is scored at all', async () => {
    book.data = withSignals([]);
    const { container } = render(await PlanPage());
    expect(container.querySelector('[data-plan-empty]')?.textContent).toBe(
      'No names to plan from yet. Lyra has not scored a name with a price, so there is nothing to size a trade from.',
    );
  });

  it('lists a scored name and says nothing about an empty list', async () => {
    book.data = withSignals([live, sample]);
    const { container } = render(await PlanPage());
    expect(container.querySelector('[data-plan-empty]')).toBeNull();
    expect(container.querySelector('option[value="LIVE1"]')).toBeTruthy();
    expect(container.querySelector('option[value="SAMP1"]')).toBeNull();
  });
});

describe('/saved', () => {
  it('shows the score now for a scored name and none for a sample one', async () => {
    window.localStorage.setItem(
      'lyra.researchQueue.v1',
      JSON.stringify([
        { symbol: 'LIVE1', kind: 'ticker', label: 'Live One', savedAt: '2026-12-01T00:00:00Z', savedScore: 50 },
        { symbol: 'SAMP1', kind: 'ticker', label: 'Sample One', savedAt: '2026-12-01T00:00:00Z', savedScore: 40 },
      ]),
    );
    book.data = withSignals([live, sample]);
    render(await SavedPage());
    expect(screen.getByRole('heading', { level: 1, name: 'Saved' })).toBeTruthy();
    const liveRow = (await screen.findByRole('link', { name: 'LIVE1' })).closest('div.px-3') as HTMLElement;
    const sampleRow = screen.getByRole('link', { name: 'SAMP1' }).closest('div.px-3') as HTMLElement;
    expect(liveRow.textContent).toContain('61/100');
    expect(liveRow.textContent).toContain('score +11');
    expect(sampleRow.textContent).not.toContain('/100');
    expect(sampleRow.textContent).toContain('score n/a');
  });
});
