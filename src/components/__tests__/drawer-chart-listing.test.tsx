// @vitest-environment jsdom
/** The signal drawer places its chart from the ticker list on every path that builds rows, Solo included. */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { demoDashboardData } from '@/lib/demo-data';
import { latestSignals, listingOf, withListings } from '@/lib/data';
import type { SignalRow, TickerSetting } from '@/types/scanner';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.resetModules();
});

async function drawerFor(row: SignalRow) {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ ok: false }))));
  const { SignalDrawer } = await import('@/components/SignalDrawer');
  render(<SignalDrawer signal={row} onClose={() => {}} />);
}

describe('Solo rows carry the listing from the demo ticker list', () => {
  const solo = withListings(demoDashboardData.signals, demoDashboardData.tickers);

  it('a Solo NVDA row opens NASDAQ:NVDA in the drawer, and a NYSE name opens NYSE', async () => {
    const nvda = solo.find((r) => r.symbol === 'NVDA')!;
    expect(nvda.exchange).toBe('NASDAQ');
    await drawerFor(nvda);
    expect(screen.getByText(/NASDAQ:NVDA/)).toBeTruthy();
    cleanup();
    const crm = solo.find((r) => r.symbol === 'CRM');
    if (crm) {
      await drawerFor(crm);
      expect(screen.getByText(/NYSE:CRM/)).toBeTruthy();
    }
  });

  it('every demo signal is in the list, so every Solo row can be placed', () => {
    for (const row of solo) expect(row.exchange, row.symbol).toBeTruthy();
  });

  it('a name missing from the list says there is no chart for it', async () => {
    const stray = withListings([{ ...demoDashboardData.signals[0], symbol: 'ZZZZ' }], demoDashboardData.tickers)[0];
    expect(stray.exchange).toBeUndefined();
    await drawerFor(stray);
    expect(screen.getByText('No live chart for this name here.')).toBeTruthy();
  });

  it('an inactive listing draws no chart', async () => {
    const tickers = demoDashboardData.tickers.map((t) => (t.symbol === 'NVDA' ? { ...t, isActive: false } : t));
    const row = withListings(demoDashboardData.signals.filter((r) => r.symbol === 'NVDA'), tickers)[0];
    expect(row.tickerActive).toBe(false);
    await drawerFor(row);
    expect(screen.getByText('No live chart for this name here.')).toBeTruthy();
  });
});

describe('the one helper', () => {
  const list = [{ ...demoDashboardData.tickers[0], symbol: 'AAPL', exchange: 'NasdaqGS', isActive: true }] as TickerSetting[];
  it('matches case-insensitively and gives nothing for an unlisted name', () => {
    expect(listingOf('aapl', list)).toEqual({ exchange: 'NasdaqGS', tickerActive: true });
    expect(listingOf('MSFT', list)).toEqual({});
  });

  it('latestSignals uses it', () => {
    const rows = latestSignals(
      [{ symbol: 'AAPL', signal_score: 50, signal_status: 'watch', signal_type: 'x', raw_payload: {} } as never],
      list,
    );
    expect(rows[0]).toMatchObject({ exchange: 'NasdaqGS', tickerActive: true });
  });
});
