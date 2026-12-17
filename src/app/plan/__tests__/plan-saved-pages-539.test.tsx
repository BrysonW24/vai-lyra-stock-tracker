// @vitest-environment jsdom
/**
 * Row 539 (V6-015): /plan with only sample names listed no symbol and said nothing about why. It now
 * says why above the empty picker. /plan and /saved had no render test; these render both pages with
 * a book of sample names, of no names, and of a live one, and read what they draw.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { demoDashboardData } from '@/lib/demo-data';
import type { DashboardData } from '@/types/scanner';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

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
      'The list is empty because the available prices are samples. You can type a ticker and enter your own price.',
    );
    expect(screen.getAllByRole('status').length).toBeGreaterThan(0);
    // On this device with no saved currency, the plan says so instead of planning in US dollars.
    expect(screen.getByText("Your currency isn't set.")).toBeTruthy();
    expect(screen.queryByText('SAMP1')).toBeNull();
  });

  it('says why when no name is scored at all', async () => {
    book.data = withSignals([]);
    const { container } = render(await PlanPage());
    expect(container.querySelector('[data-plan-empty]')?.textContent).toBe(
      'The list has no scored names with a price yet. You can type a ticker and enter your own price.',
    );
  });

  it('lists a scored name and says nothing about an empty list', async () => {
    book.data = withSignals([live, sample]);
    const { container } = render(await PlanPage());
    expect(container.querySelector('[data-plan-empty]')).toBeNull();
    expect(screen.getByRole('button', { name: /Change ticker, currently LIVE1/ })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Change ticker/ }));
    expect(screen.getByRole('button', { name: /^LIVE1/ })).toBeTruthy();
    expect(screen.queryByText('SAMP1')).toBeNull();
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
    const liveRow = (await screen.findByRole('link', { name: 'LIVE1' })).closest('li') as HTMLElement;
    const sampleRow = screen.getByRole('link', { name: 'SAMP1' }).closest('li') as HTMLElement;
    expect(liveRow.textContent).toContain('Score 61');
    expect(liveRow.textContent).toContain('score +11');
    expect(sampleRow.textContent).not.toContain('Score 40');
    expect(sampleRow.textContent).toContain('score n/a');
    expect(screen.queryByText(/improved/)).toBeNull();
  });
});
