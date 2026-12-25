// @vitest-environment jsdom
/**
 * /settings/rules when the live read failed: the seven fixed values still show, the one value worked
 * out from the last scan (the timeframe) says it is not known, and a notice says why.
 */
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { demoDashboardData } from '@/lib/demo-data';
import type { DashboardData } from '@/types/scanner';

const board = vi.hoisted(() => ({ data: null as unknown as DashboardData }));
vi.mock('@/lib/data', () => ({ getDashboardData: async () => board.data }));
vi.mock('@/components/AppShell', () => ({ AppShell: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => '/settings/rules' }));
afterEach(cleanup);

/** What Production returns when the read failed: mode 'supabase', flagged unavailable, no rows, a failed run. */
const failedRead: DashboardData = {
  ...demoDashboardData,
  generatedFrom: 'supabase',
  mode: 'supabase',
  unavailable: true,
  latestRun: { ...demoDashboardData.latestRun, status: 'failed', timeframe: '1h', startedAt: '', finishedAt: '' },
  signals: [],
  alerts: [],
  tickers: [],
  portfolio: [],
  watchlist: [],
  signalChanges: [],
  scoreHistory: [],
};

const show = async (data: DashboardData) => {
  board.data = data;
  const page = await import('@/app/settings/rules/page');
  render(<>{await page.default()}</>);
};

describe('/settings/rules when the read failed', () => {
  it('says the timeframe is not known, and why, and never states one from an empty read', async () => {
    await show(failedRead);
    const reads = screen.getByRole('region', { name: 'What the score reads' });
    expect(within(reads).getByText('Timeframe').closest('li')?.textContent).toBe('TimeframeNot known');
    expect(reads.textContent).not.toMatch(/Hourly|Daily/);
    expect(screen.getByText('The last scan could not be read')).toBeTruthy();
    expect(screen.getByText('So the timeframe of the scores shown is not known just now.')).toBeTruthy();
  });

  it('keeps the seven fixed values, which no read changes', async () => {
    await show(failedRead);
    const levels = screen.getByRole('region', { name: 'Score levels' });
    expect(levels.textContent).toContain(`Worth watching${demoDashboardData.thresholds.watchlist}`);
    expect(levels.textContent).toContain(`Strong setup${demoDashboardData.thresholds.alert}`);
    expect(within(levels).getByText('Counts as a change').closest('li')?.textContent).toContain(`${demoDashboardData.thresholds.signalChange} points`);
    const reads = screen.getByRole('region', { name: 'What the score reads' });
    const fixed = within(within(reads).getByText('The fixed settings').closest('details')!);
    for (const [name, value] of [['RSI period', '14'], ['MACD', '12 / 26 / 9'], ['Moving averages', '20 / 50 / 200'], ['Volume minimum', '0.8x']]) {
      expect(fixed.getByText(name).closest('li')?.textContent).toContain(value);
    }
    expect(screen.getByText('The other values are fixed and have not changed.')).toBeTruthy();
  });

  it('shows no notice when the read worked', async () => {
    const signals = demoDashboardData.signals.slice(0, 2).map((signal) => ({ ...signal, score: 70, sample: false, scoredOn: 'daily' as const }));
    await show({ ...demoDashboardData, mode: 'supabase', latestRun: { ...demoDashboardData.latestRun, timeframe: '1h' }, signals });
    expect(screen.queryByText('The last scan could not be read')).toBeNull();
    expect(screen.getByText('Timeframe').closest('li')?.textContent).toBe('TimeframeDaily');
  });
});
