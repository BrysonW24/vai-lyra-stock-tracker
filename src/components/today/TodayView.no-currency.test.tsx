// @vitest-environment jsdom
/** With no saved currency, Today says only what is really left out: cash always, and a second line only for a book in more than one currency. */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { demoDashboardData } from '@/lib/demo-data';
import type { PortfolioHolding } from '@/types/scanner';
import { TodayView } from './TodayView';

vi.mock('next/link', () => ({ default: ({ href, children, ...props }: { href: string; children: ReactNode }) => <a href={href} {...props}>{children}</a> }));
vi.mock('@/lib/use-solo-quotes', () => ({ useSoloQuotes: () => ({}) }));
vi.mock('@/components/GoalCockpit', () => ({ GoalCockpit: () => null }));
vi.mock('@/components/NextBestActions', () => ({ NextBestActions: () => null }));
afterEach(cleanup);

const row = (symbol: string, currency: string, marketValue: number) =>
  ({ symbol, currency, marketValue, costBasis: marketValue - 100, unrealisedPnl: 100, quantity: 10, averageBuyPrice: 5, averagePrice: 5, price: marketValue / 10 }) as unknown as PortfolioHolding;

const renderToday = (portfolio: PortfolioHolding[]) =>
  render(<TodayView
    data={{ ...demoDashboardData, portfolio }}
    profile={{ baseCurrency: null, cash: 0, monthlyContribution: null, targetAmount: null, primaryGoal: null, riskComfort: null, maxPositionPct: null }}
    events={[]}
    calendarSource="sample"
    signedIn
    nowIso="2026-12-11T00:00:00Z"
  />);

it('names only the cash for a book in one currency, whose total is still drawn', () => {
  const { container } = renderToday([row('NVDA', 'USD', 500), row('AMD', 'USD', 400)]);
  expect(screen.getByText("Your currency isn't set.")).toBeTruthy();
  expect(screen.getByText('Your cash is left out until then.')).toBeTruthy();
  expect(container.textContent).not.toContain('book total are left out');
  expect(container.textContent).not.toContain('keeps its own total');
});

it('adds the one line about separate totals for a book in two currencies', () => {
  const { container } = renderToday([row('NVDA', 'USD', 500), row('BHP.AX', 'AUD', 1000)]);
  expect(screen.getByText('Your cash is left out until then.')).toBeTruthy();
  expect(screen.getByText('Each currency in your book keeps its own total, and none is added to another.')).toBeTruthy();
  expect(container.textContent).not.toContain('book total are left out');
});
