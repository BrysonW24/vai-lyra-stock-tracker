// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const request = vi.fn();
vi.mock('@/lib/request-holding-actions', () => ({ holdingsKey: () => 'MSFT', requestHoldingActions: () => request() }));

import { DividendsPanel } from '@/components/portfolio/DividendsPanel';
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
});
