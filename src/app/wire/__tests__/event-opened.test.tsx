// @vitest-environment jsdom
/**
 * A date opened from Latest news carries what the same date carries on /calendar: the company and its
 * group under the title, and where the name sits in the reader's own book.
 */
import type { ReactNode } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import WirePage from '@/app/wire/page';

const reads = vi.hoisted(() => ({ data: {} as Record<string, unknown> }));
vi.mock('@/lib/data', () => ({ getDashboardData: async () => reads.data }));
vi.mock('@/lib/intelligence-live', () => ({ getIntelligenceLive: async () => ({ source: 'live', feed: [] }) }));
// A report long past, so it is on the wire whatever day the test runs.
vi.mock('@/lib/calendar-live', () => ({
  getCalendarEventsLive: async () => ({ source: 'live', events: [{ id: 'adbe', date: '2026-12-10', type: 'earnings', ticker: 'ADBE', title: 'ADBE Earnings', importance: 'high' }] }),
}));
vi.mock('@/components/AppShell', () => ({ AppShell: ({ children }: { children: ReactNode }) => children }));

afterEach(cleanup);

const account = (over: Record<string, unknown> = {}) => ({
  mode: 'supabase',
  generatedFrom: 'supabase',
  signalChanges: [],
  signals: [],
  tickers: [{ symbol: 'ADBE', companyName: 'Adobe', category: 'software' }],
  portfolio: [],
  watchlist: [],
  ...over,
});

/** Opens Adobe's report from the page and returns the opened event's words. */
async function opened(data: Record<string, unknown>): Promise<string> {
  reads.data = data;
  render(await WirePage());
  fireEvent.click(screen.getByRole('button', { name: /Adobe earnings/ }));
  return document.querySelector('[role="dialog"]')!.textContent!.replace(/\s+/g, ' ');
}

describe('a date opened from Latest news', () => {
  it('gives the company with its group, and says the reader holds the name', async () => {
    const text = await opened(account({ portfolio: [{ symbol: 'ADBE' }] }));
    expect(text).toContain('ADBE · Adobe · Software');
    expect(text).toMatch(/In your bookHeld(?!,)/);
  });

  it('says the name is on the watchlist, or in both lists', async () => {
    expect(await opened(account({ watchlist: [{ symbol: 'ADBE' }] }))).toContain('In your bookOn your watchlist');
    cleanup();
    expect(await opened(account({ portfolio: [{ symbol: 'ADBE' }], watchlist: [{ symbol: 'ADBE' }] }))).toContain('In your bookHeld, on your watchlist');
  });

  it('says nothing about a book when the name is in neither list', async () => {
    expect(await opened(account({ portfolio: [{ symbol: 'MSFT' }] }))).not.toContain('In your book');
  });

  it("never treats the demo tour's sample book as the reader's own", async () => {
    const text = await opened(account({ mode: 'demo', generatedFrom: 'demo', portfolio: [{ symbol: 'ADBE' }], watchlist: [{ symbol: 'ADBE' }] }));
    expect(text).toContain('ADBE · Adobe · Software');
    expect(text).not.toContain('In your book');
  });
});
