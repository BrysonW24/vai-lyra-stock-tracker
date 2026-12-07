// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const request = vi.fn();
vi.mock('@/lib/request-holding-actions', () => ({ holdingsQuery: () => 'MSFT', requestHoldingActions: () => request() }));

import { DividendsPanel } from '@/components/portfolio/DividendsPanel';
import type { DashboardData } from '@/types/scanner';

const data = { mode: 'supabase', portfolio: [{ symbol: 'MSFT', quantity: 1, averagePrice: 100 }] } as unknown as DashboardData;
const msft = (exDates: string[]) => ({
  MSFT: { currency: 'USD', readAt: new Date().toISOString(), splits: [], dividends: exDates.map((exDate) => ({ exDate, amount: 0.75 })) },
});

afterEach(cleanup);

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
});
