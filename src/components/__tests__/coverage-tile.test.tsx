// @vitest-environment jsdom
/** The console's Coverage face states the sectors the scanned names span, not one hand-written sector. */
import { act, cleanup, render } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MetricStrip } from '@/components/MetricStrip';
import { demoDashboardData } from '@/lib/demo-data';
import type { DashboardData } from '@/types/scanner';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const [first, second] = demoDashboardData.signals;
const ticker = (symbol: string, category: string) => ({ ...demoDashboardData.tickers[0], symbol, category });
const account = {
  ...demoDashboardData,
  mode: 'supabase',
  signals: [first, second],
  tickers: [ticker(first.symbol, 'semiconductor'), ticker(second.symbol, 'small_cap_emergence'), ticker('UNSCANNED', 'software')],
} as unknown as DashboardData;

/** Every face the strip rotates through over a minute. */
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

describe('the Coverage face', () => {
  it('counts the sectors of the scanned names only', () => {
    const seen = faces(account);
    expect(seen).toContain('US · 2 sectors');
    expect(seen).not.toMatch(/US tech/);
  });

  it('says the data is unavailable when the read failed', () => {
    expect(faces({ ...account, unavailable: true, signals: [] })).toContain('data unavailable');
  });

  it('has a privacy page that does not say only US tech is tracked', () => {
    expect(readFileSync('src/app/privacy/page.tsx', 'utf8')).not.toMatch(/US technology-stock/);
  });
});
