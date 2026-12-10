// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const request = vi.fn();
vi.mock('@/lib/request-holding-actions', () => ({ holdingsKey: () => 'MSFT', requestHoldingActions: () => request() }));

import { DividendsPanel } from '@/components/portfolio/DividendsPanel';
import { clockTime } from '@/lib/format';
import type { DashboardData } from '@/types/scanner';

const data = { mode: 'supabase', portfolio: [{ symbol: 'MSFT', quantity: 1, averagePrice: 100 }] } as unknown as DashboardData;
const msft = (exDates: string[]) => ({
  MSFT: { currency: 'USD', readAt: new Date().toISOString(), splits: [], dividends: exDates.map((exDate) => ({ exDate, amount: 0.75 })) },
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('DividendsPanel', () => {
  it('says plainly that upcoming dates are not available when the source lists none', async () => {
    request.mockResolvedValue(msft(['2020-02-19']));
    render(<DividendsPanel data={data} />);
    expect(await screen.findByText(/Upcoming dividend dates are not available from this source/)).toBeTruthy();
  });

  it('does not say they are unavailable while showing one', async () => {
    request.mockResolvedValue(msft(['2999-01-02']));
    render(<DividendsPanel data={data} />);
    expect(await screen.findByText(/Upcoming: ex-date/)).toBeTruthy();
    expect(screen.queryByText(/not available from this source/)).toBeNull();
  });

  it('splits upcoming from recent by the New York day, not the UTC day (row 420)', async () => {
    // 03:00 UTC on 11 Dec is 14:00 on the 11th in Sydney, but still the evening of the 10th in New York:
    // an ex-date of the 11th has not arrived. The UTC day (11 Dec) called it recent.
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-11T03:00:00Z') });
    request.mockResolvedValue(msft(['2026-12-11']));
    render(<DividendsPanel data={data} />);
    expect(await screen.findByText(/Upcoming: ex-date/)).toBeTruthy();
  });

  it('calls an ex-date recent once New York reaches that day', async () => {
    // 06:00 UTC on 11 Dec is 01:00 on the 11th in New York.
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-11T06:00:00Z') });
    request.mockResolvedValue(msft(['2026-12-11']));
    render(<DividendsPanel data={data} />);
    expect(await screen.findByText(/Last 12 months:/)).toBeTruthy();
    expect(screen.queryByText(/Upcoming: ex-date/)).toBeNull();
  });

  it('gives the read as a clock time, which stays true while the page is open', async () => {
    request.mockResolvedValue(msft(['2020-02-19']));
    render(<DividendsPanel data={data} />);
    const line = (await screen.findByText(/Yahoo Finance price history/)).textContent ?? '';
    expect(line).toMatch(/price history, read at \d{1,2}:\d{2}\s?[ap]m\. Amounts are per share/);
    // "10 seconds ago" was still on the page two minutes later.
    expect(line).not.toMatch(/ago/);
  });
});

describe('clockTime', () => {
  const zone = 'Australia/Sydney';
  it('gives the time alone for a read today, in the zone asked for', () => {
    // 04:42 UTC is 3:42 pm in Sydney on 10 December.
    expect(clockTime('2026-12-10T04:42:00Z', new Date('2026-12-10T06:00:00Z'), zone)).toBe('at 3:42 pm');
    expect(clockTime('2026-12-10T04:42:00Z', new Date('2026-12-10T06:00:00Z'), 'UTC')).toBe('at 4:42 am');
  });
  it('adds the day when the read was not today in that zone', () => {
    // 13:30 UTC on the 9th is 12:30 am on the 10th in Sydney, so against the 11th it names the 10th.
    expect(clockTime('2026-12-09T13:30:00Z', new Date('2026-12-11T01:00:00Z'), zone)).toBe('on 10 Dec at 12:30 am');
    // The same two instants share a day in Sydney but not in UTC.
    expect(clockTime('2026-12-09T13:30:00Z', new Date('2026-12-10T01:00:00Z'), zone)).toBe('at 12:30 am');
    expect(clockTime('2026-12-09T13:30:00Z', new Date('2026-12-10T01:00:00Z'), 'UTC')).toBe('on 9 Dec at 1:30 pm');
  });
});
