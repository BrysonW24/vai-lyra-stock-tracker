// @vitest-environment jsdom
import type { ReactNode } from 'react';
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import WirePage from '@/app/wire/page';
import type { MarketEvent } from '../market-events';

const database = vi.hoisted(() => ({ client: vi.fn(), from: vi.fn(), select: vi.fn(), order: vi.fn(), limit: vi.fn(), returns: vi.fn() }));
vi.mock('@/lib/supabase/server', () => ({ createSupabaseServerClient: database.client }));
const source = vi.hoisted(() => ({ name: null as string | null }));
vi.mock('@/lib/data', () => ({
  getDashboardData: async () => ({ mode: 'supabase', generatedFrom: 'supabase', signalChanges: [] }),
}));
vi.mock('@/lib/intelligence-live', () => ({ getIntelligenceLive: async () => ({ source: 'live', feed: [] }) }));
vi.mock('@/lib/calendar-live', () => ({ getCalendarEventsLive: async () => ({ source: 'live', events: [] }) }));
vi.mock('@/components/AppShell', () => ({ AppShell: ({ children }: { children: ReactNode }) => children }));

const event: MarketEvent = {
  id: 'index_move:^GSPC:2026-12-10',
  kind: 'index_move',
  subject: '^GSPC',
  region: 'us',
  session_date: '2026-12-10',
  detected_at: '2026-12-11T01:17:00Z',
  move_pct: -2.3,
  themes: [],
  evidence: {},
  source_name: 'Yahoo Finance daily closes',
  source_url: 'https://finance.yahoo.com/quote/%5EGSPC/',
  read_at: '2026-12-10T22:30:00Z',
};

beforeEach(() => {
  vi.resetAllMocks();
  database.client.mockResolvedValue(database);
  database.from.mockReturnValue(database);
  database.select.mockReturnValue(database);
  database.order.mockReturnValue(database);
  database.limit.mockReturnValue(database);
});
afterEach(cleanup);

async function renderMarketEvents() {
  render(await WirePage());
  return within(screen.getByRole('region', { name: 'Latest market events' }));
}

describe('Live Wire market events', () => {
  it('renders stored moves and scheduled dates with original provenance', async () => {
    database.returns.mockResolvedValue({
      data: [
        { ...event, id: 'scheduled:fomc-decision:2026-12-11', kind: 'scheduled', session_date: '2026-12-11',
          move_pct: null, evidence: { title: 'US Federal Reserve rate decision' },
          source_name: 'Federal Reserve FOMC calendar', source_url: 'https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm' },
        event,
      ],
      error: null,
    });

    const marketEvents = await renderMarketEvents();
    expect(database.from).toHaveBeenCalledWith('market_events');
    expect(database.order).toHaveBeenNthCalledWith(1, 'session_date', { ascending: false });
    expect(database.limit).toHaveBeenCalledWith(8);
    expect(marketEvents.getByText('US Federal Reserve rate decision')).toBeTruthy();
    expect(marketEvents.getByText('The S&P 500 -2.3%')).toBeTruthy();
    // The number is of those shown, never of all that were recorded, and the newest can still be to come.
    expect(marketEvents.getByText('The latest 2, dated to 11 Dec 2026')).toBeTruthy();
    const source = marketEvents.getByRole('link', { name: /Yahoo Finance daily closes/ });
    expect(source.getAttribute('href')).toBe(event.source_url);
    expect(source.querySelector('time')?.dateTime).toBe(event.read_at);
    expect(marketEvents.getByText('10 Dec 2026').getAttribute('datetime')).toBe(event.session_date);
    const displayedTimes = marketEvents.getAllByRole('time').map((time) => time.getAttribute('datetime'));
    expect(displayedTimes).toContain(event.detected_at);
  });

  it('labels missing provenance on a legacy row without dropping it', async () => {
    database.returns.mockResolvedValue({ data: [{ ...event, source_name: null, source_url: null, read_at: null }], error: null });
    const marketEvents = await renderMarketEvents();
    expect(marketEvents.getByText('The S&P 500 -2.3%')).toBeTruthy();
    expect(marketEvents.getByText('The latest one, dated 10 Dec 2026')).toBeTruthy();
    expect(marketEvents.getByText('Source not recorded.')).toBeTruthy();
    expect(marketEvents.getByText('Source read time not recorded.')).toBeTruthy();
    expect(marketEvents.queryByRole('link')).toBeNull();
  });

  it.each([
    ['refused', 'Harbor Mining Limited', false, false],
    ['allowed again', 'Broadcom Inc.', true, false],
    ['not checked', null, true, true],
  ])('shows an ex-dividend notice only for a ticker that is still the same company: %s', async (_when, name, shown, unsure) => {
    source.name = name;
    vi.stubGlobal('fetch', vi.fn(async () => {
      if (!source.name) throw new Error('timed out');
      return new Response(JSON.stringify({ chart: { result: [{ meta: { longName: source.name } }] } }));
    }));
    // The not-checked case takes another ticker: a pass is kept for an hour.
    const ticker = name ? 'AVGO' : 'MSFT';
    database.returns.mockResolvedValue({
      data: [{ ...event, id: 'x', kind: 'scheduled', subject: `ex-dividend:${ticker}`, move_pct: null, evidence: { title: `${ticker} goes ex-dividend` } }, event],
      error: null,
    });
    const marketEvents = await renderMarketEvents();
    expect(Boolean(marketEvents.queryByText(`${ticker} goes ex-dividend`))).toBe(shown);
    expect(Boolean(marketEvents.queryByText('Lyra could not check that this ticker is still the same company.'))).toBe(unsure);
    expect(marketEvents.getByText('The S&P 500 -2.3%')).toBeTruthy();
    vi.unstubAllGlobals();
  });

  it('shows zero records only after a successful read', async () => {
    database.returns.mockResolvedValue({ data: [], error: null });
    const marketEvents = await renderMarketEvents();
    expect(marketEvents.getByText('No market events to show.')).toBeTruthy();
  });

  it.each([
    ['a missing table', { data: null, error: { code: 'PGRST205' } }],
    ['a missing result', { data: null, error: null }],
  ])('shows a load failure for %s', async (_scenario, response) => {
    database.returns.mockResolvedValue(response);
    const marketEvents = await renderMarketEvents();
    expect(marketEvents.getByText(/Market events could not be loaded/)).toBeTruthy();
    expect(marketEvents.queryByText(/No market events to show/)).toBeNull();
  });

  it('explains when the source is unconfigured', async () => {
    database.client.mockResolvedValue(null);
    const marketEvents = await renderMarketEvents();
    expect(marketEvents.getByText(/market event source is unavailable in this mode/)).toBeTruthy();
    expect(database.from).not.toHaveBeenCalled();
  });
});
