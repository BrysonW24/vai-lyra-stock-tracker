// @vitest-environment jsdom
/** The two Home cards that replaced the Signals and Catalyst radar boards. */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SimpleEvents } from '@/components/simple/SimpleEvents';
import { SimpleSignals } from '@/components/simple/SimpleSignals';
import { CATALYSTS_CURATED_AS_OF } from '@/lib/catalysts';
import { demoDashboardData } from '@/lib/demo-data';
import type { DashboardData } from '@/types/scanner';

vi.mock('@/components/TickerLogo', () => ({ TickerLogo: () => null }));
afterEach(cleanup);

describe('Events that could move a name', () => {
  it('says the hand-kept list is old, with its date and age, when nothing is in the week', () => {
    const now = new Date(Date.parse(`${CATALYSTS_CURATED_AS_OF}T12:00:00Z`) + 183 * 86_400_000);
    const { container } = render(<SimpleEvents now={now} />);
    expect(screen.getByText('None this week')).toBeTruthy();
    expect(container.textContent).toMatch(/183\s+days\s+ago/);
    expect(container.textContent).toMatch(/13\s+Jun\s+2026/);
    expect(container.querySelector('[data-events]')).toBeNull();
  });

  it('lists what falls in the week, three at most, with the day', () => {
    const { container } = render(<SimpleEvents now={new Date(`${CATALYSTS_CURATED_AS_OF}T00:00:00Z`)} />);
    const rows = container.querySelectorAll('[data-events] > li');
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.length).toBeLessThanOrEqual(3);
    expect(screen.getByText('This week')).toBeTruthy();
  });
});

describe('Recent setup changes', () => {
  const data = (extra: Partial<DashboardData> = {}): DashboardData => ({ ...demoDashboardData, mode: 'supabase', ...extra }) as DashboardData;

  it('shows the biggest moves with the change in words, three at most', () => {
    const { container } = render(<SimpleSignals data={data()} />);
    const rows = container.querySelectorAll('[data-changes] > li');
    expect(rows.length).toBe(3);
    expect(container.textContent).toContain('upgraded to Strong Setup');
    expect(container.textContent).toContain('+9 points');
    expect(container.textContent).toContain('-12 points');
  });

  it('says there are none, in the header alone', () => {
    const { container } = render(<SimpleSignals data={data({ signalChanges: [] })} />);
    expect(screen.getByText('No changes since the last scan')).toBeTruthy();
    expect(container.querySelector('[data-changes]')).toBeNull();
  });

  it('says so when the read failed, and shows no changes', () => {
    const { container } = render(<SimpleSignals data={data({ unavailable: true })} />);
    expect(screen.getByText('Setup changes are unavailable just now.')).toBeTruthy();
    expect(container.querySelector('[data-changes]')).toBeNull();
  });

  it('carries the Sample mark on the demo data', () => {
    render(<SimpleSignals data={data({ mode: 'demo' })} />);
    expect(screen.getByText('Sample')).toBeTruthy();
  });
});
