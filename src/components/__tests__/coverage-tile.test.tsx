// @vitest-environment jsdom
/** The console's Coverage face states the sectors the scanned names span, not one hand-written sector. */
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import PrivacyPage from '@/app/privacy/page';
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

  // At 375 the tile is 97px wide: '11 sectors' set normally is 100px, set tighter 89px.
  it('sets a two-digit count tighter on a phone, and a one-digit count as before', () => {
    const symbols = Array.from({ length: 11 }, (_, i) => `S${i}`);
    const eleven = {
      ...account,
      signals: symbols.map((symbol) => ({ ...first, symbol })),
      tickers: symbols.map((symbol, i) => ticker(symbol, `category_${i}`)),
    } as unknown as DashboardData;
    const detail = (data: DashboardData, text: string) => {
      vi.useFakeTimers();
      const view = render(<MetricStrip data={data} />);
      for (let i = 0; i < 40; i++) {
        const found = [...view.container.querySelectorAll('p')].find((p) => p.textContent === text);
        if (found) return found.className;
        act(() => void vi.advanceTimersByTime(1500));
      }
      return '';
    };
    expect(detail(eleven, 'US · 11 sectors')).toContain('max-sm:tracking-tighter');
    cleanup();
    const two = detail(account, 'US · 2 sectors');
    expect(two).toContain('text-ink-3');
    expect(two).not.toContain('tracking');
  });

  it('says the data is unavailable when the read failed', () => {
    expect(faces({ ...account, unavailable: true, signals: [] })).toContain('data unavailable');
  });

  it('has a privacy page that does not say only US tech is tracked', () => {
    const shown = render(<PrivacyPage />).container.textContent;
    expect(shown).toContain('research software for tracking stock momentum.');
    expect(shown).not.toMatch(/US technology-stock/);
  });
});
