// @vitest-environment jsdom
/** Home's tapes, dates and government money say where each figure came from and when it was read. */
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CatalystCountdown } from '@/components/CatalystCountdown';
import { MacroContextStrip } from '@/components/MacroContextStrip';
import { MarketContextStrip } from '@/components/MarketContextStrip';
import { CalendarRead } from '@/components/calendar/CalendarRead';
import { SimpleComingUp } from '@/components/simple/SimpleComingUp';
import { SimpleEvents } from '@/components/simple/SimpleEvents';
import { SimpleGovernment } from '@/components/simple/SimpleGovernment';
import type { CalendarEvent } from '@/lib/calendar';
import { demoDashboardData } from '@/lib/demo-data';
import type { MacroSnapshot } from '@/lib/macro-context';
import { demoMarketContext } from '@/lib/market-context';
import type { DashboardData } from '@/types/scanner';

vi.mock('@/components/TickerLogo', () => ({ TickerLogo: () => null }));

/** 9:05pm on Thursday 24 December in Sydney, the zone these tests read in. */
const NOW = new Date('2026-12-24T10:20:00Z');
const READ = '2026-12-24T10:05:00Z';
const sourceLine = (container: HTMLElement) => [...container.querySelectorAll('[data-tape-read]')].map((node) => node.textContent);

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
  vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockReturnValue({ timeZone: 'Australia/Sydney', locale: 'en-AU', calendar: 'gregory', numberingSystem: 'latn' } as Intl.ResolvedDateTimeFormatOptions);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('the Markets tape', () => {
  it('says Yahoo Finance and when it was read, on a line under it', () => {
    const { container } = render(<MarketContextStrip data={{ ...demoMarketContext, source: 'live', capturedAt: READ }} />);
    expect(sourceLine(container)[0]).toBe('Yahoo Finance, read 9:05pm');
    // Said once, on its own line: the tape itself still holds its figures and nothing else.
    expect(sourceLine(container)).toHaveLength(1);
    expect(container.querySelector('.tape')?.textContent).not.toContain('Yahoo');
  });

  it('names the day of an old read, so an old figure never looks fresh', () => {
    const { container } = render(<MarketContextStrip data={{ ...demoMarketContext, source: 'live', capturedAt: '2026-12-11T10:05:00Z' }} />);
    expect(sourceLine(container)[0]).toBe('Yahoo Finance, read 11 Dec, 9:05pm');
  });

  it('gives no source to a sample figure and no time to a read whose time was not kept', () => {
    expect(sourceLine(render(<MarketContextStrip data={demoMarketContext} />).container)).toEqual([]);
    cleanup();
    expect(sourceLine(render(<MarketContextStrip data={{ ...demoMarketContext, source: 'live', capturedAt: '' }} />).container)).toEqual([]);
  });
});

describe('the day on each Markets figure', () => {
  const live = { ...demoMarketContext, source: 'live' as const, capturedAt: READ };
  const item = (container: HTMLElement, name: string) =>
    [...container.querySelectorAll('.tape a')].map((node) => node.textContent ?? '').find((text) => text.includes(name));

  it('gives each its own, so a Thursday close in Sydney never reads as New York on Wednesday', () => {
    const { container } = render(
      <MarketContextStrip data={{ ...live, days: { sp500: '2026-12-23', ndx: '2026-12-23', dow: '2026-12-23', axjo: '2026-12-24', gold: '2026-12-24' } }} />,
    );
    for (const name of ['S&P 500', 'Nasdaq 100', 'Dow']) expect(item(container, name)).toContain('Wed 23 Dec');
    for (const name of ['ASX 200', 'Gold']) expect(item(container, name)).toContain('Thu 24 Dec');
  });

  it('leaves the day off a figure whose day was not kept, and never lends it another one', () => {
    const { container } = render(<MarketContextStrip data={{ ...live, days: { sp500: '2026-12-23' } }} />);
    expect(item(container, 'S&P 500')).toContain('Wed 23 Dec');
    expect(item(container, 'ASX 200')).not.toContain('Dec');
    expect(item(container, 'Gold')).not.toContain('Dec');
  });
});

describe('a close and a price still trading', () => {
  const days = { sp500: '2026-12-23', ndx: '2026-12-23', dow: '2026-12-23', axjo: '2026-12-24', gold: '2026-12-24' };
  const live = { ...demoMarketContext, source: 'live' as const, capturedAt: READ, days };
  const item = (container: HTMLElement, name: string) =>
    [...container.querySelectorAll('.tape a')].map((node) => node.textContent ?? '').find((text) => text.includes(name));

  it('calls a finished figure a close and gives a moving one its time', () => {
    const { container } = render(<MarketContextStrip data={{ ...live, movingAt: { gold: '2026-12-24T09:55:00Z' } }} />);
    expect(item(container, 'S&P 500')).toContain('Wed 23 Dec close');
    expect(item(container, 'ASX 200')).toContain('Thu 24 Dec close');
    expect(item(container, 'Gold')).toContain('at 8:55pm');
    expect(item(container, 'Gold')).not.toContain('close');
  });

  it('gives the day too when a moving price was read on another day', () => {
    const { container } = render(<MarketContextStrip data={{ ...live, movingAt: { gold: '2026-12-23T09:55:00Z' } }} />);
    expect(item(container, 'Gold')).toContain('at 23 Dec, 8:55pm');
  });

  it('never calls a figure a close when the snapshot did not say', () => {
    const { container } = render(<MarketContextStrip data={live} />);
    expect(container.querySelector('.tape')?.textContent).toContain('Thu 24 Dec');
    expect(container.querySelector('.tape')?.textContent).not.toContain('close');
  });
});

describe('the Australia tape', () => {
  const cash = { label: 'Cash rate', value: '4.35%', source: 'RBA', sourceUrl: 'https://www.rba.gov.au/', period: 'Nov 2026' };
  const dollar = { label: 'AUD/USD', value: '0.6584', source: 'Yahoo Finance', sourceUrl: 'https://finance.yahoo.com/quote/AUDUSD%3DX/', readAt: READ };
  const macro = (over: Partial<MacroSnapshot>): MacroSnapshot => ({
    country: 'Australia', countryCode: 'AU', stance: 'hold', stanceLabel: 'Cash rate steady', asOf: '2026-12-24',
    indicators: [cash, dollar], chartPackUrl: '', chartPackLabel: '', isDemo: false, ...over,
  });

  it('names each figure\'s own source: the month for the rate, the time for the dollar', () => {
    const { container } = render(<MacroContextStrip data={macro({})} />);
    expect(sourceLine(container)[0]).toBe('Cash rate: RBA, Nov 2026 · AUD/USD: Yahoo Finance, read 9:05pm');
  });

  it('gives the dollar the day its rate is for, not only when it was read', () => {
    const { container } = render(<MacroContextStrip data={macro({ indicators: [cash, { ...dollar, day: '2026-12-23' }] })} />);
    expect(sourceLine(container)[0]).toBe('Cash rate: RBA, Nov 2026 · AUD/USD: Yahoo Finance, Wed 23 Dec, read 9:05pm');
  });

  it('says nothing for a seeded figure beside a live one', () => {
    const { container } = render(<MacroContextStrip data={macro({ isDemo: true, liveOverlay: ['AUD/USD'] })} />);
    expect(sourceLine(container)[0]).toBe('AUD/USD: Yahoo Finance, read 9:05pm');
  });
});

describe('dates from the calendar', () => {
  const source = { name: 'Finnhub earnings and IPO calendar', url: null, readAt: '2026-12-23T01:00:00Z' };
  const event = (over: Partial<CalendarEvent> = {}): CalendarEvent => ({ id: 'e1', date: '2026-12-28', type: 'earnings', ticker: 'NVDA', title: 'NVDA results', importance: 'medium', source, ...over });
  const data = { ...demoDashboardData, mode: 'supabase', portfolio: [], watchlist: [{ symbol: 'NVDA' }] } as unknown as DashboardData;
  const line = (container: HTMLElement) => container.querySelector('[data-calendar-read]')?.textContent ?? null;

  it('says which calendar and which day under Coming up', () => {
    const { container } = render(<SimpleComingUp data={data} events={[event()]} source="live" />);
    expect(line(container)).toBe('Finnhub calendar, read Wed 23 Dec');
  });

  it('says it under Events, from the rows shown', async () => {
    const { container } = render(<SimpleEvents data={data} events={[event(), event({ id: 'far', date: '2027-03-01', source: { ...source, readAt: '2026-12-24T01:00:00Z' } })]} source="live" />);
    await waitFor(() => expect(line(container)).toBe('Finnhub calendar, read Wed 23 Dec'));
  });

  it('says it under the countdown', async () => {
    const macro = event({ id: 'fomc-decision-2026-12-30', type: 'macro', ticker: null, date: '2026-12-30', title: 'FOMC decision', source: { name: 'Federal Reserve meeting schedule', url: null, readAt: '2026-12-07T00:00:00Z', dayOnly: true } });
    const { container } = render(<CatalystCountdown events={[macro]} calendarSource="live" pageMode="supabase" />);
    await waitFor(() => expect(line(container)).toContain('Federal Reserve meeting schedule, checked Mon 7 Dec'));
  });

  it('names each source with its own day when a Fed date sits beside an earnings date', () => {
    const fed = event({ id: 'fed', type: 'macro', ticker: null, source: { name: 'Federal Reserve meeting schedule', url: null, readAt: '2026-12-07T00:00:00Z', dayOnly: true } });
    const ipo = event({ id: 'ipo', type: 'ipo', source: { name: 'Finnhub IPO calendar', url: null, readAt: '2026-12-22T01:00:00Z' } });
    const { container } = render(<CalendarRead events={[event(), fed, ipo]} handKept="2026-06-13" />);
    expect(line(container)).toBe("Finnhub calendar, read Wed 23 Dec · Federal Reserve meeting schedule, checked Mon 7 Dec · Lyra's own list, updated 13 Jun 2026");
  });

  it('draws nothing for a row whose source was not stored, and dates Lyra\'s own list', () => {
    expect(render(<CalendarRead events={[event({ source: undefined })]} />).container.textContent).toBe('');
    cleanup();
    expect(render(<CalendarRead events={[]} handKept="2026-06-13" />).container.textContent).toBe("Lyra's own list, updated 13 Jun 2026");
  });
});

it('dates the count of government awards by when USAspending was read', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({ ok: true, source: 'live', fetchedAt: READ, awards: [{ id: 'a' }, { id: 'b' }] }) }));
  render(<SimpleGovernment backed={3} leaders={['Power Grid']} />);
  expect(await screen.findByText('2 awards on record · USAspending, read 9:05pm')).toBeTruthy();
  expect(screen.getByText("3 names in Lyra's June 2026 research")).toBeTruthy();
});
