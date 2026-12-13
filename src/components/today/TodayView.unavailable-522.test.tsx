// @vitest-environment jsdom
/**
 * Row 522: the shared frame has an "unavailable" state. Today uses it when the market read fails, so
 * the failure is said in words with one mark, never shown as a ready or sample screen.
 */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { demoDashboardData } from '@/lib/demo-data';
import { StateFrame } from '@/components/visual/SharedVisuals';
import { TodayView } from './TodayView';

vi.mock('next/link', () => ({ default: ({ href, children, ...props }: { href: string; children: ReactNode }) => <a href={href} {...props}>{children}</a> }));
vi.mock('@/lib/use-solo-quotes', () => ({ useSoloQuotes: () => ({}) }));
vi.mock('@/components/GoalCockpit', () => ({ GoalCockpit: () => null }));
vi.mock('@/components/NextBestActions', () => ({ NextBestActions: () => null }));
afterEach(cleanup);

const profile = { baseCurrency: 'USD', cash: 0, monthlyContribution: null, targetAmount: null, primaryGoal: null, riskComfort: null, maxPositionPct: null };

it('the shared frame says a failed read in words and keeps what can still be shown', () => {
  const { container } = render(<StateFrame title="Price" state={{ kind: 'unavailable', message: 'Prices could not be read just now.' }}><span>still here</span></StateFrame>);
  expect(container.querySelector('[data-mark="unavailable"]')).toBeTruthy();
  expect(screen.getByRole('status').textContent).toBe('Prices could not be read just now.');
  expect(screen.getByText('still here')).toBeTruthy();
});

it('Today marks a failed market read as unavailable, not ready or sample', () => {
  const { container } = render(<TodayView
    data={{ ...demoDashboardData, mode: 'supabase', unavailable: true }}
    profile={profile}
    events={[]}
    calendarSource="sample"
    signedIn={false}
    nowIso="2026-12-11T00:00:00Z"
  />);
  expect(container.querySelectorAll('[data-mark="unavailable"]')).toHaveLength(1);
  expect(container.querySelectorAll('[data-mark="sample"]')).toHaveLength(0);
  expect(screen.getByRole('status').textContent).toContain('could not be read just now');
  expect(screen.getByText('Your data could not be read just now.')).toBeTruthy();
});
