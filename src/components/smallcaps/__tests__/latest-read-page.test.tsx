import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import Page from '@/app/small-caps/[symbol]/page';
import { readDailyScores, type DailyScore } from '@/lib/daily-scores';
import { getDashboardData } from '@/lib/data';
import { demoDashboardData } from '@/lib/demo-data';

vi.mock('@/lib/data', () => ({ getDashboardData: vi.fn() }));
vi.mock('@/lib/retired-symbols', () => ({ isRetired: async () => false }));
vi.mock('@/lib/investor-filings', async (original) => ({ ...(await original<object>()), getFundMovesRead: async () => ({ moves: [], status: 'read' }) }));
vi.mock('@/components/tickers/read-new', async (original) => ({ ...(await original<object>()), readNew: async () => [] }));
// The page asks the SEC for the company opened. These tests never reach it: company-filings.test.tsx covers the read.
vi.mock('@/lib/sec/company-filings', () => ({ readCompanyFilings: async () => ({ status: 'unavailable' }) }));
vi.mock('@/components/AppShell', () => ({ AppShell: ({ children }: { children: ReactNode }) => <>{children}</> }));
vi.mock('@/lib/daily-scores', async (original) => ({ ...(await original<object>()), readDailyScores: vi.fn() }));

const row = (symbol: string): DailyScore => ({ symbol, companyName: symbol, score: 61, status: 'watchlist_setup', day: '2026-12-24', close: 4.21, currency: 'USD' });
const open = async (daily: DailyScore[] | null, over: object = {}) => {
  vi.mocked(getDashboardData).mockResolvedValue({ ...demoDashboardData, mode: 'supabase', signals: [], ...over } as never);
  vi.mocked(readDailyScores).mockResolvedValue(daily);
  return renderToStaticMarkup(await Page({ params: Promise.resolve({ symbol: 'POWL' }) }));
};

describe('a small company opened, with the once-a-day read', () => {
  it('shows the close and opens the stock page when it has been read', async () => {
    const html = await open([row('POWL')]);
    expect(html).toContain('US$4.21');
    expect(html).toContain('href="/tickers/POWL"');
  });

  it('says how long it has had none when others were read, and opens no stock page', async () => {
    const html = await open([row('LUNR')]);
    expect(html).toContain('No read in the last 6 days');
    expect(html).not.toContain('href="/tickers/POWL"');
  });

  it('has no Latest close card when no company was read lately', async () => {
    const html = await open([]);
    expect(html).not.toContain('Latest close');
    expect(html).not.toContain('No read in the last');
    expect(html).toContain('Why it matters');
  });

  it('says the data is unavailable when the daily read or the scan could not be read', async () => {
    expect(await open(null)).toContain('Data unavailable');
    const unread = await open([], { unavailable: true });
    expect(unread).toContain('Data unavailable');
    expect(unread).not.toContain('No read in the last');
  });
});
