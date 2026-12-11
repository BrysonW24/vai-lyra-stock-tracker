// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { demoDashboardData } from '@/lib/demo-data';
import { TodayView } from './TodayView';

vi.mock('next/link', () => ({ default: ({ href, children, ...props }: { href: string; children: ReactNode }) => <a href={href} {...props}>{children}</a> }));
vi.mock('@/lib/use-solo-quotes', () => ({ useSoloQuotes: () => ({}) }));
vi.mock('@/components/GoalCockpit', () => ({ GoalCockpit: () => null }));
vi.mock('@/components/NextBestActions', () => ({ NextBestActions: () => null }));
afterEach(cleanup);

it('Today keeps its one heading and labels the sample story before the figures, with source and method behind a tap', () => {
  const { container } = render(<TodayView
    data={demoDashboardData}
    profile={{ baseCurrency: 'USD', cash: 0, monthlyContribution: null, targetAmount: null, primaryGoal: null, riskComfort: null, maxPositionPct: null }}
    events={[]}
    calendarSource="sample"
    signedIn={false}
    nowIso="2026-12-11T00:00:00Z"
  />);
  expect(screen.getAllByRole('heading', { level: 1 }).map((heading) => heading.textContent)).toEqual(['Today']);
  expect(container.querySelectorAll('[data-mark="sample"]')).toHaveLength(1);
  expect(screen.getByText('Your book')).toBeTruthy();
  fireEvent.click(screen.getByText('Source and method'));
  expect(screen.getByText(/Example market data and sample book/)).toBeTruthy();
  expect(screen.getByText(/Deterministic book totals/)).toBeTruthy();
});
