// @vitest-environment jsdom
/** Row 580: while a scan runs, Home says it is running and keeps the last finished scan's figures; it never shows 0 names. */
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MetricStrip } from '@/components/MetricStrip';
import { demoDashboardData } from '@/lib/demo-data';
import type { DashboardData } from '@/types/scanner';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const [first, second] = demoDashboardData.signals;
const base = { ...demoDashboardData, mode: 'supabase', signals: [first, second] } as unknown as DashboardData;
const withRun = (latestRun: Partial<DashboardData['latestRun']>) => ({ ...base, latestRun: { ...base.latestRun, ...latestRun } }) as DashboardData;

function faces(data: DashboardData) {
  vi.useFakeTimers();
  const view = render(<MetricStrip data={data} />);
  let seen = view.container.textContent ?? '';
  for (let i = 0; i < 40; i++) {
    act(() => void vi.advanceTimersByTime(1500));
    seen += view.container.textContent ?? '';
  }
  return seen;
}

describe('the Scan and Coverage faces while a scan runs', () => {
  const finishedAt = new Date(Date.now() - 40 * 60_000).toISOString();

  it('says Running, with the last finished scan beside it and its names counted', () => {
    const seen = faces(withRun({ status: 'success', finishedAt, tickersScanned: 99, scanning: true }));
    expect(seen).toContain('Running');
    expect(seen).toContain('Last finished');
    expect(seen).toContain('99');
  });

  it('on the very first scan, counts nothing yet and says so instead of 0', () => {
    const startedAt = new Date(Date.now() - 60_000).toISOString();
    const seen = faces(withRun({ status: 'running', startedAt, finishedAt: startedAt, tickersScanned: 0, scanning: true }));
    expect(seen).toContain('First scan under way');
    expect(seen).toContain('Counting');
    expect(seen).not.toMatch(/Scanned 1 minute ago/);
  });

  it('with no scan running the tile is as it was: no Running', () => {
    const seen = faces(withRun({ status: 'success', finishedAt, tickersScanned: 99 }));
    expect(seen).not.toContain('Running');
    expect(seen).not.toContain('Counting');
  });
});
