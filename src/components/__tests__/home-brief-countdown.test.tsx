// @vitest-environment jsdom
/**
 * Home's daily brief and countdown as kit cards: the brief is two sentences about the reader's book
 * with every line one tap deeper (the AI offer, in the same row, says it sends them "as shown here");
 * the countdown is the economy and listing dates of the next two weeks, in days, marks sample dates
 * and how sure a date is; and both open a real page.
 */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const narrated = vi.hoisted(() => ({ asked: 0 }));
vi.mock('@/components/BriefAiNarration', () => ({ BriefAiNarration: () => { narrated.asked += 1; return null; } }));

import { CatalystCountdown, untilWords } from '@/components/CatalystCountdown';
import { DailyBriefCard } from '@/components/DailyBriefCard';
import { bookBriefSentences, buildDailyBrief } from '@/lib/daily-brief';
import { demoDashboardData } from '@/lib/demo-data';
import type { CalendarEvent } from '@/lib/calendar';
import type { MarketContextSnapshot } from '@/lib/market-context';
import { reportsToday } from '@/lib/own-reports';
import type { DashboardData } from '@/types/scanner';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const TINY = /text-\[(8|9|10|11)px\]/;

function market(source: MarketContextSnapshot['source'], regime: MarketContextSnapshot['regime'] = 'risk_on'): MarketContextSnapshot {
  return {
    capturedAt: '2026-12-17T21:00:00Z',
    sp500Price: null, sp500ChangePct: null, nasdaqPrice: null, nasdaqChangePct: 0.8, dowPrice: null, dowChangePct: null,
    vixPrice: 17.3, vixChangePct: null, yield10y: null, yield10yChangePct: null, goldPrice: null, goldChangePct: null,
    oilPrice: null, oilChangePct: null, btcPrice: null, btcChangePct: null, fearGreedIndex: null, fearGreedLabel: null,
    regime, source,
  };
}

describe('the daily brief on Home', () => {
  /** One holding that moved 0.65% on Friday 18 December, and a clock on the Monday after, 10am in New York. */
  const held = demoDashboardData.portfolio.find((holding) => demoDashboardData.signals.some((signal) => signal.symbol === holding.symbol))!;
  const oneHolding = (over: Partial<DashboardData> = {}): DashboardData => ({
    ...demoDashboardData,
    mode: 'supabase',
    portfolio: [held],
    signals: demoDashboardData.signals.map((signal) => ({ ...signal, priceChange1d: 0.65, priceDay: '2026-12-18', priceFinal: true })),
    ...over,
  });
  const report = (ticker: string, date: string): CalendarEvent => ({ id: `earnings-${ticker}-${date}`, date, type: 'earnings', ticker, title: `${ticker} Earnings`, importance: 'high' });
  const monday = () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-21T15:00:00Z'));
  };
  const sentences = (container: HTMLElement) => [...container.querySelectorAll('[data-brief-line]')].map((line) => line.textContent);

  it('is two sentences: how the book moved, and how many names held report today', () => {
    monday();
    const { container } = render(<DailyBriefCard data={oneHolding()} market={market('live')} events={[report(held.symbol, '2026-12-21'), report('ZZZ', '2026-12-21')]} />);
    expect(screen.getByText('About your book')).toBeTruthy();
    expect(sentences(container)).toEqual(['Your book rose 0.65% on Friday.', 'One name you hold reports today.']);
  });

  it('says what the calendar shows when no name reports, and nothing about reports when it was not read', () => {
    monday();
    const quiet = render(<DailyBriefCard data={oneHolding()} market={market('live')} events={[report(held.symbol, '2026-12-22')]} />);
    expect(sentences(quiet.container)[1]).toBe('The calendar shows none of your names reporting today.');
    cleanup();
    const unread = render(<DailyBriefCard data={oneHolding()} market={market('live')} events={null} />);
    expect(sentences(unread.container)).toEqual(['Your book rose 0.65% on Friday.']);
  });

  it('says a move it could not read was not read, never that the book stood still', () => {
    const { container } = render(<DailyBriefCard data={oneHolding({ signals: [] })} market={market('live')} />);
    expect(sentences(container)).toEqual(["Your book's move could not be read."]);
  });

  it('words a fall, a flat day, an open session and a count', () => {
    const friday = { open: false, day: 'Friday' };
    expect(bookBriefSentences({ pct: -1.234, session: friday, reporting: null })).toEqual(['Your book fell 1.23% on Friday.']);
    expect(bookBriefSentences({ pct: -0.001, session: friday, reporting: null })).toEqual(['Your book did not move on Friday.']);
    expect(bookBriefSentences({ pct: 0.4, session: { open: true, day: 'today' }, reporting: 2 })).toEqual(['Your book rose 0.40% so far today.', 'Two names you hold report today.']);
    expect(bookBriefSentences({ pct: 0.4, session: null, reporting: 12 })).toEqual(["Your book rose 0.40% over each holding's latest session.", '12 names you hold report today.']);
  });

  it("reads today on each name's own market", () => {
    // Tue 22 Dec 2026, 9am in Sydney; still Mon 21 Dec, 5pm, in New York.
    const now = new Date('2026-12-21T22:00:00Z');
    const events = [report('AAA', '2026-12-21'), report('BBB', '2026-12-22'), report('XYZ.AX', '2026-12-22'), { ...report('CCC', '2026-12-21'), type: 'ipo' as const }];
    expect(reportsToday(now, events, ['XYZ.AX', 'AAA', 'BBB', 'CCC', 'AAA'])).toEqual(['XYZ.AX', 'AAA']);
  });

  it('keeps the whole brief for a reader who watches names but holds none', () => {
    const watching = oneHolding({ portfolio: [] });
    const live = market('live');
    const { container } = render(<DailyBriefCard data={watching} market={live} />);
    expect(watching.watchlist.length).toBeGreaterThan(0);
    expect(screen.getByText('Add what you own to get a brief')).toBeTruthy();
    // Nothing is said about a book there is none of.
    expect(sentences(container)).toEqual([]);
    const brief = buildDailyBrief(watching, live);
    const text = container.querySelector('details')?.textContent ?? '';
    expect(text).toContain('The whole brief');
    expect(text).toContain(brief.headline);
    expect(brief.lines.map((line) => line.label)).toEqual(expect.arrayContaining(['Market', 'Watchlist']));
    for (const line of brief.lines) expect(text).toContain(line.text);
  });

  it('with no holdings and no watchlist asks for them in the header alone, and says nothing while a book is being read', () => {
    const { container, rerender } = render(<DailyBriefCard data={oneHolding({ portfolio: [], watchlist: [] })} market={market('live')} />);
    expect(screen.getByText('Add what you own to get a brief')).toBeTruthy();
    expect(sentences(container)).toEqual([]);
    expect(container.querySelector('details')).toBeNull();
    rerender(<DailyBriefCard data={oneHolding({ portfolio: [] })} market={market('live')} reading />);
    expect(container.textContent).not.toContain('Add what you own');
    expect(sentences(container)).toEqual([]);
  });

  it('keeps the whole brief closed, and asks the AI for its words only once it is opened', () => {
    narrated.asked = 0;
    const { container } = render(<DailyBriefCard data={demoDashboardData} market={market('live')} />);
    expect(container.querySelector('details')?.open).toBe(false);
    expect(narrated.asked).toBe(0);
    fireEvent.click(screen.getByText('The whole brief'));
    expect(narrated.asked).toBeGreaterThan(0);
  });

  it('keeps the headline and every line of the brief one tap deeper, with no replayed "listening" lines', () => {
    const live = market('live');
    const { container } = render(<DailyBriefCard data={demoDashboardData} market={live} />);
    const brief = buildDailyBrief(demoDashboardData, live);
    const text = container.querySelector('details')?.textContent ?? '';
    expect(text).toContain(brief.headline);
    for (const line of brief.lines) {
      expect(text).toContain(line.label);
      expect(text).toContain(line.text);
    }
    expect(container.querySelectorAll('details li')).toHaveLength(brief.lines.length);
    expect(text).not.toMatch(/listening|\bNEW\b|\bHOT\b/);
    expect(text).toContain('Auto-generated from the latest scan.');
  });

  it('a line about a name opens its setup; the arrow opens the portfolio', () => {
    const { container } = render(<DailyBriefCard data={demoDashboardData} market={market('live')} />);
    const named = buildDailyBrief(demoDashboardData, market('live')).lines.filter((line) => line.symbol);
    expect(named.length).toBeGreaterThan(0);
    for (const line of named) expect(container.querySelector(`a[href="/tickers/${line.symbol}/more?view=setup"]`)).not.toBeNull();
    expect(container.querySelector('a[href="/portfolio"]')?.textContent).toBe('Open your portfolio');
    for (const row of container.querySelectorAll('details li > a, details li > div')) expect(row.className).toContain('min-h-11');
  });

  it('names the backdrop only from a live market read', () => {
    render(<DailyBriefCard data={demoDashboardData} market={market('live')} />);
    expect(document.body.textContent).toContain('Risk-on backdrop');
    cleanup();
    const { container } = render(<DailyBriefCard data={demoDashboardData} market={market('sample')} />);
    expect(container.textContent).not.toContain('Risk-on backdrop');
    // The sample read is said in the Market line itself.
    expect(container.textContent).toContain('Sample market figures');
  });

  it('draws no text under 12px', () => {
    const { container } = render(<DailyBriefCard data={demoDashboardData} market={market('live')} />);
    for (const el of container.querySelectorAll('*')) expect(el.getAttribute('class') ?? '', el.textContent ?? '').not.toMatch(TINY);
  });
});

describe('the countdown on Home', () => {
  const event = (id: string, date: string, title: string, importance: CalendarEvent['importance'] = 'high'): CalendarEvent => ({
    id, date, type: 'macro', ticker: null, title, importance,
  });
  const events = [
    event('rba-decision-2027-02-03', '2027-02-03', 'RBA Cash Rate Decision (2:30pm Sydney)'),
    event('fomc-decision-2027-01-27', '2027-01-27', 'FOMC Rate Decision (2:00pm New York)'),
    event('cpi-2027-01-22', '2027-01-22', 'US prices', 'medium'),
    event('jobs-2027-01-21', '2027-01-21', 'US jobs', 'low'),
  ];
  // Wed 20 Jan 2027, 11am in Sydney: every date above is inside the next two weeks.
  const at = (instant = '2027-01-20T00:00:00Z') => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(instant));
  };
  const SYDNEY = 'Australia/Sydney';

  it('shows the three biggest live dates soonest first, by plain name, in days, each opening the calendar', () => {
    at();
    const { container } = render(<CatalystCountdown events={events} calendarSource="live" pageMode="supabase" zone={SYDNEY} />);
    const rows = [...container.querySelectorAll('li')];
    expect(rows.map((row) => row.querySelector('.font-semibold')?.textContent)).toEqual(['US prices', 'US rate decision', 'Reserve Bank decision']);
    expect(rows[0].textContent).toContain('Fri 22 Jan');
    expect(rows[0].textContent).toContain('2 days');
    expect(rows[2].textContent).toContain('14 days');
    for (const row of rows) expect(row.querySelector('a')?.getAttribute('href')).toBe('/calendar');
    expect(container.querySelector('[data-mark="sample"]')).toBeNull();
    expect(within(container).getByText('Open the calendar').closest('a')?.getAttribute('href')).toBe('/calendar');
  });

  it('looks two weeks ahead and says when none falls there, never of a calendar that holds no dates', () => {
    // Tue 19 Jan in Sydney: the Reserve Bank date is 15 days off.
    at('2027-01-19T00:00:00Z');
    const far = render(<CatalystCountdown events={events} calendarSource="live" pageMode="supabase" zone={SYDNEY} />);
    expect(far.container.textContent).not.toContain('Reserve Bank decision');
    expect(far.container.textContent).toContain('US rate decision');
    cleanup();
    at('2027-03-01T00:00:00Z');
    const later = [event('fomc-decision-2027-03-17', '2027-03-17', 'FOMC Rate Decision')];
    const none = render(<CatalystCountdown events={later} calendarSource="live" pageMode="supabase" zone={SYDNEY} />);
    expect(none.container.textContent).toContain('None in the next two weeks');
    expect(none.container.querySelectorAll('li')).toHaveLength(0);
    cleanup();
    const unread = render(<CatalystCountdown events={[]} calendarSource="live" pageMode="supabase" zone={SYDNEY} />);
    expect(unread.container.textContent).toContain('This is not a sign the calendar is clear.');
    expect(unread.container.textContent).not.toContain('None in the next two weeks');
  });

  it('marks sample dates on the demo tour, and leaves them out anywhere else', () => {
    at();
    const { container } = render(<CatalystCountdown events={events} calendarSource="sample" pageMode="demo" />);
    expect(container.querySelector('[data-mark="sample"]')).not.toBeNull();
    cleanup();
    const solo = render(<CatalystCountdown events={events} calendarSource="sample" pageMode="solo" />);
    expect(solo.container.querySelectorAll('li')).toHaveLength(0);
    expect(solo.container.textContent).toContain('No dates loaded yet. This is not a sign the calendar is clear.');
  });

  it('says when a curated date is only expected or rumoured, and a curated row opens nothing', () => {
    at('2026-06-01T00:00:00Z');
    const { container } = render(<CatalystCountdown events={[]} calendarSource="live" pageMode="supabase" />);
    const rows = [...container.querySelectorAll('li')];
    expect(rows.length).toBeGreaterThan(0);
    expect(container.textContent).toMatch(/date (expected|rumoured)/);
    for (const row of rows) expect(row.querySelector('a')).toBeNull();
  });

  it('counts in the unit a reader plans by', () => {
    const now = Date.UTC(2027, 0, 1);
    expect(untilWords(now + 3 * 86_400_000 + 5_000, now)).toBe('3 days');
    expect(untilWords(now + 86_400_000, now)).toBe('1 day');
    expect(untilWords(now + 5 * 3_600_000, now)).toBe('5 hrs');
    expect(untilWords(now + 3_600_000, now)).toBe('1 hr');
    expect(untilWords(now + 60_000, now)).toBe('Under an hour');
  });

  it('draws no text under 12px', () => {
    at();
    const { container } = render(<CatalystCountdown events={events} calendarSource="live" pageMode="supabase" />);
    for (const el of container.querySelectorAll('*')) expect(el.getAttribute('class') ?? '').not.toMatch(TINY);
  });
});
