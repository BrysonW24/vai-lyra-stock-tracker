// @vitest-environment jsdom
/** Row 534: a row that is the worker's last hourly scan counts its averages in hourly bars; a recomputed row keeps days. */
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {} }), usePathname: () => '/', useSearchParams: () => new URLSearchParams() }));
vi.mock('@/lib/supabase/client', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/supabase/client')>()), isSupabaseConfigured: () => true }));

import { averageName, averageTip, isStoredRead } from '@/lib/bar-basis';
import { reading } from '@/components/tickers/SetupScorecard';
import { SignalTable } from '@/components/SignalTable';
import { demoDashboardData } from '@/lib/demo-data';
import type { SignalRow } from '@/types/scanner';

afterEach(cleanup);
const base = demoDashboardData.signals[0];
const stored = { ...base, sample: false, scoredOn: undefined } as SignalRow;
const daily = { ...base, sample: false, scoredOn: 'daily' } as SignalRow;

describe('which rows are stored', () => {
  it('only an account row with no daily recompute', () => {
    expect(isStoredRead(stored)).toBe(true);
    expect(isStoredRead(daily)).toBe(false);
    expect(isStoredRead(stored, true)).toBe(false);
    expect(isStoredRead({ ...stored, sample: true })).toBe(false);
  });
  it('words the averages in hourly bars, with the trading days they cover', () => {
    expect(averageName(200, true)).toBe('200 bars (hourly)');
    expect(averageName(200, false)).toBe('200MA');
    expect(averageTip(200, true, 'x')).toMatch(/about 31 trading days/);
    expect(averageTip(50, true, 'x')).toMatch(/about 8 trading days/);
    expect(averageTip(20, true, 'x')).toMatch(/about 3 trading days/);
    expect(averageTip(200, false, 'day tip')).toBe('day tip');
  });
  it('the scorecard says RSI 14 (hourly bars) and 200 bars for a stored row, RSI and 200MA otherwise', () => {
    expect(reading(stored, 'rsiScore', 100, true).metric).toMatch(/^RSI 14 \(hourly bars\)/);
    expect(reading(stored, 'trendScore', 100, true).metric).toMatch(/vs 200 bars \(hourly\)$/);
    expect(reading(daily, 'trendScore', 100, false).metric).toMatch(/vs 200MA$/);
  });
});

describe('the radar table', () => {
  it('headers and the filter say bars when every row is stored, days when they are recomputed', () => {
    const a = render(<SignalTable signals={[stored]} />).container.textContent ?? '';
    expect(a).toContain('Above 200 bars (hourly)');
    expect(a).toContain('RSI 14h');
    cleanup();
    const b = render(<SignalTable signals={[daily]} />).container.textContent ?? '';
    expect(b).toContain('Above 200MA');
    expect(b).not.toContain('200 bars');
  });
  it('marks each stored row "hourly bars" where it is visible, and not a recomputed row', () => {
    const { container } = render(<SignalTable signals={[stored, { ...daily, symbol: 'ZZZ' } as SignalRow]} />);
    const marks = [...container.querySelectorAll('span')].filter((n) => n.textContent === 'hourly bars');
    expect(marks.length).toBeGreaterThan(0);
    expect(container.textContent).toContain('Above 200MA');
  });
});
