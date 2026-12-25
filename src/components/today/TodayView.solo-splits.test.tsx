// @vitest-environment jsdom
import { render, screen, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { demoDashboardData } from '@/lib/demo-data';
import { TodayView } from './TodayView';

vi.mock('next/link', () => ({ default: ({ href, children, ...props }: { href: string; children: ReactNode }) => <a href={href} {...props}>{children}</a> }));
vi.mock('@/lib/local-portfolio', () => ({ loadLocalHoldings: () => [], PORTFOLIO_CHANGED_EVENT: 'portfolio-changed' }));
vi.mock('@/lib/local-watchlist', () => ({
  loadLocalWatchlist: () => [{ symbol: 'NVDA', targetBuyPrice: 1000, levelSetAt: '2026-11-01T16:00:00Z' }],
  WATCHLIST_CHANGED_EVENT: 'watchlist-changed',
}));
vi.mock('@/lib/onboarding-summary', () => ({ loadOnboardingSummary: () => null }));
vi.mock('@/lib/use-solo-quotes', () => ({ useSoloQuotes: () => ({}) }));
vi.mock('@/lib/use-split-history', () => ({ useSplitHistory: () => () => ({ splits: [{ date: '2026-11-20', factor: 10, label: '10-for-1' }] }) }));
vi.mock('@/components/GoalCockpit', () => ({ GoalCockpit: () => null }));
vi.mock('@/components/NextBestActions', () => ({ NextBestActions: () => null }));

it('uses the split-adjusted Solo level in Today instead of the price typed in old shares', async () => {
  const signal = { ...demoDashboardData.signals[0], symbol: 'NVDA', close: 90, sample: false, lastUpdated: '2026-12-12T20:00:00Z' };
  const data = { ...demoDashboardData, mode: 'solo' as const, signals: [signal], portfolio: [], watchlist: [], unavailable: false };
  render(<TodayView
    data={data}
    profile={{ baseCurrency: 'USD', cash: 0, monthlyContribution: null, targetAmount: null, primaryGoal: null, riskComfort: null, maxPositionPct: null }}
    events={[]}
    calendarSource="sample"
    signedIn={false}
    nowIso="2026-12-13T00:00:00Z"
  />);
  await waitFor(() => expect(screen.getByText(/NVDA is US\$90\.00, at or below the US\$100\.00 level you set/)).toBeTruthy());
  expect(screen.queryByText(/\$1,000\.00 level you set/)).toBeNull();
});
