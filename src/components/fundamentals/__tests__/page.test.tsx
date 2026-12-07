// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const readSecFundamentals = vi.fn();
vi.mock('@/lib/sec/read', () => ({ readSecFundamentals: () => readSecFundamentals() }));
vi.mock('@/lib/data', () => ({ getDashboardData: async () => ({}) }));
vi.mock('@/components/AppShell', () => ({ AppShell: ({ children }: { children: ReactNode }) => <>{children}</> }));

import FundamentalsPage from '@/app/fundamentals/page';

afterEach(cleanup);

describe('/fundamentals page', () => {
  it('says the data is unavailable when SEC answered for no name', async () => {
    readSecFundamentals.mockResolvedValue({ rows: [{ symbol: 'NVDA', name: 'Nvidia', state: 'failed' }], pending: 0 });
    render(await FundamentalsPage());
    expect(screen.getByText('Data unavailable')).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();
  });
});
