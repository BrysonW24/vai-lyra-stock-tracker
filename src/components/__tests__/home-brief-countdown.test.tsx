// @vitest-environment jsdom
/**
 * Home's daily brief and countdown as kit cards: every brief line stays on screen (the AI offer
 * says it sends them "as shown here"), the countdown reads in days, marks sample dates and how sure
 * a date is, and both open a real page.
 */
import { cleanup, render, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/components/BriefAiNarration', () => ({ BriefAiNarration: () => null }));

import { CatalystCountdown, untilWords } from '@/components/CatalystCountdown';
import { DailyBriefCard } from '@/components/DailyBriefCard';
import { buildDailyBrief } from '@/lib/daily-brief';
import { demoDashboardData } from '@/lib/demo-data';
import type { CalendarEvent } from '@/lib/calendar';
import type { MarketContextSnapshot } from '@/lib/market-context';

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
  it('shows the headline and every line of the brief, with no replayed "listening" lines', () => {
    const live = market('live');
    const { container } = render(<DailyBriefCard data={demoDashboardData} market={live} />);
    const brief = buildDailyBrief(demoDashboardData, live);
    const text = container.textContent ?? '';
    expect(text).toContain(brief.headline);
    for (const line of brief.lines) {
      expect(text).toContain(line.label);
      expect(text).toContain(line.text);
    }
    expect(container.querySelectorAll('li')).toHaveLength(brief.lines.length);
    expect(text).not.toMatch(/listening|\bNEW\b|\bHOT\b/);
    expect(text).toContain('Auto-generated from the latest scan.');
  });

  it('a line about a name opens its setup; the arrow opens the portfolio', () => {
    const { container } = render(<DailyBriefCard data={demoDashboardData} market={market('live')} />);
    const named = buildDailyBrief(demoDashboardData, market('live')).lines.filter((line) => line.symbol);
    expect(named.length).toBeGreaterThan(0);
    for (const line of named) expect(container.querySelector(`a[href="/tickers/${line.symbol}/more?view=setup"]`)).not.toBeNull();
    expect(container.querySelector('a[href="/portfolio"]')?.textContent).toBe('Open your portfolio');
    for (const row of container.querySelectorAll('li > a, li > div')) expect(row.className).toContain('min-h-11');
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
    event('rba-decision-2027-02-03', '2027-02-03', 'Reserve Bank decision'),
    event('fomc-decision-2027-01-27', '2027-01-27', 'US rate decision'),
    event('cpi-2027-01-14', '2027-01-14', 'US prices', 'medium'),
    event('jobs-2027-01-09', '2027-01-09', 'US jobs', 'low'),
  ];

  it('shows the three biggest live dates soonest first, in days, each opening the calendar', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2027-01-07T00:00:00Z'));
    const { container } = render(<CatalystCountdown events={events} calendarSource="live" pageMode="supabase" />);
    const rows = [...container.querySelectorAll('li')];
    expect(rows.map((row) => row.querySelector('.font-semibold')?.textContent)).toEqual(['US prices', 'US rate decision', 'Reserve Bank decision']);
    expect(rows[0].textContent).toContain('Thu 14 Jan · Economy');
    expect(rows[0].textContent).toMatch(/\d+ days/);
    for (const row of rows) expect(row.querySelector('a')?.getAttribute('href')).toBe('/calendar');
    expect(container.querySelector('[data-mark="sample"]')).toBeNull();
    expect(within(container).getByText('Open the calendar').closest('a')?.getAttribute('href')).toBe('/calendar');
  });

  it('marks sample dates on the demo tour, and leaves them out anywhere else', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2027-01-07T00:00:00Z'));
    const { container } = render(<CatalystCountdown events={events} calendarSource="sample" pageMode="demo" />);
    expect(container.querySelector('[data-mark="sample"]')).not.toBeNull();
    cleanup();
    const solo = render(<CatalystCountdown events={events} calendarSource="sample" pageMode="solo" />);
    expect(solo.container.querySelectorAll('li')).toHaveLength(0);
    expect(solo.container.textContent).toContain('No dates loaded yet. This is not a sign the calendar is clear.');
  });

  it('says when a curated date is only expected or rumoured, and a curated row opens nothing', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-06-01T00:00:00Z'));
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
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2027-01-07T00:00:00Z'));
    const { container } = render(<CatalystCountdown events={events} calendarSource="live" pageMode="supabase" />);
    for (const el of container.querySelectorAll('*')) expect(el.getAttribute('class') ?? '').not.toMatch(TINY);
  });
});
