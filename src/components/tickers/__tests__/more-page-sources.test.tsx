// @vitest-environment jsdom
/** On a stock's More page the earnings date, the score and a written summary each say where they are from, and nothing is guessed. */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ResearchSummary } from '@/components/tickers/ResearchSummary';
import { SetupScorecard } from '@/components/tickers/SetupScorecard';
import { ScoreFiguresPanel } from '@/components/tickers/ScoreDetail';
import { NextCatalyst, earningsLine } from '@/components/tickers/TickerInsightsPanel';
import type { CalendarEvent } from '@/lib/calendar';
import { demoDashboardData } from '@/lib/demo-data';

afterEach(() => {
  cleanup();
  window.sessionStorage.clear();
  vi.unstubAllGlobals();
});

describe('the next earnings date', () => {
  const event = (source?: CalendarEvent['source'], date = '2099-02-20'): CalendarEvent =>
    ({ id: 'e1', type: 'earnings', ticker: 'NVDA', title: 'NVDA Earnings', date, importance: 'high', ...(source ? { source } : {}) }) as CalendarEvent;
  const shown = (one: CalendarEvent, eventsSource: 'live' | 'sample' = 'live') =>
    render(<NextCatalyst symbol="NVDA" events={[one]} eventsSource={eventsSource} pageMode="demo" />).container.querySelector('[data-earnings-from]')?.textContent ?? null;
  const finnhub = { name: 'Finnhub earnings and IPO calendar', url: null, readAt: '2026-12-22T22:00:00Z' };

  it('names the calendar and the Sydney day it was read, for a coming and a past report', () => {
    expect(shown(event(finnhub))).toBe('Finnhub calendar, read Wed 23 Dec');
    cleanup();
    expect(shown(event(finnhub, '2020-02-20'))).toBe('Finnhub calendar, read Wed 23 Dec');
  });

  it('gives the source alone when no read time was kept, and no line with no source or on sample dates', () => {
    expect(shown(event({ ...finnhub, readAt: null }))).toBe('Finnhub earnings calendar');
    cleanup();
    expect(shown(event())).toBeNull();
    cleanup();
    expect(shown(event(finnhub), 'sample')).toBeNull();
  });
});

describe('how far off a report is', () => {
  const report = (date: string, ticker = 'NVDA') => [{ id: 'e1', type: 'earnings', ticker, title: `${ticker} Earnings`, date, importance: 'high' }] as CalendarEvent[];
  const line = (date: string, now: string, zone: string | null = 'Australia/Sydney', ticker = 'NVDA') => earningsLine(ticker, report(date, ticker), 'live', 'supabase', { now: new Date(now), zone });

  it("counts from the reader's own day, not the server's", () => {
    // 8am on Tue 9 Feb in Sydney is still Mon 8 Feb by the server's clock.
    expect(line('2027-02-09', '2027-02-08T21:00:00Z')).toBe('2027-02-09 (today)');
    expect(line('2027-02-10', '2027-02-08T21:00:00Z')).toBe('2027-02-10 (in 1d)');
    expect(line('2027-02-10', '2027-02-08T21:00:00Z', 'America/New_York')).toBe('2027-02-10 (in 2d)');
    expect(line('2027-02-09', '2027-02-08T21:00:00Z', null)).toBe('2027-02-09 (today)');
  });

  it("a US report is not called reported until New York's day is over", () => {
    expect(line('2027-02-08', '2027-02-08T21:00:00Z')).toBe('2027-02-08 (today in New York)');
    expect(line('2027-02-08', '2027-02-09T06:00:00Z')).toBe('Last reported 2027-02-08 (1d ago)');
  });

  it("an ASX report goes by Sydney's day, for a reader still on that day", () => {
    expect(line('2027-02-09', '2027-02-09T14:00:00Z', 'America/New_York', 'BHP.AX')).toBe('Last reported 2027-02-09 (today)');
  });

  it('says the same once its row is open', () => {
    render(<NextCatalyst symbol="NVDA" events={report('2027-02-08')} eventsSource="live" pageMode="supabase" now={new Date('2027-02-08T21:00:00Z')} zone="Australia/Sydney" />);
    expect(screen.getByText('(today in New York)')).toBeTruthy();
  });
});

describe('the figures behind the score', () => {
  const row = { ...demoDashboardData.signals[0]!, sample: false, score: 82, scoredOn: 'daily' as const, scoredDay: '2026-12-23', priceDay: '2026-12-24' };
  const said = (over: object) => render(<ScoreFiguresPanel signal={{ ...row, ...over }} mode="supabase" />).container.querySelector('[data-metrics-price-day]')?.textContent ?? null;

  it("gives the price its own day, because the line above gives the score's", () => {
    expect(said({ priceFinal: false })).toBe('Price and move: session open, Thu 24 Dec');
    cleanup();
    expect(said({ priceFinal: true, scoredDay: '2026-12-24' })).toBe('Price and move: at the close, Thu 24 Dec');
  });

  it('says no day for a made-up row', () => {
    expect(said({ sample: true })).toBeNull();
  });
});

describe('the score', () => {
  const base = { ...demoDashboardData.signals[0]!, sample: false, score: 82 };
  const shown = (over: object) => render(<SetupScorecard signal={{ ...base, ...over }} />).container.querySelector('[data-score-from]')?.textContent ?? null;

  it('says it is worked out from Yahoo Finance prices, and to which day', () => {
    expect(shown({ scoredDay: '2026-12-11' })).toBe('Worked out by Lyra from Yahoo Finance prices to Fri 11 Dec');
  });

  it('leaves the day out when none was kept, and says nothing for a made-up row or no score', () => {
    expect(shown({ scoredDay: undefined })).toBe('Worked out by Lyra from Yahoo Finance prices');
    cleanup();
    expect(shown({ sample: true, scoredDay: '2026-12-11' })).toBeNull();
    cleanup();
    expect(shown({ score: null, scoredDay: '2026-12-11' })).toBeNull();
  });
});

describe('a research summary', () => {
  const reply = { summary: 'Demand held up.', keyPoints: [], citations: ['EDGAR 10-Q'], confidence: 'medium' };
  const writtenLine = () => screen.queryByText(/^Written at/);

  it('says when it was written, and says the same time when the row is opened again', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ ok: true, result: reply }))));
    const before = Date.now();
    render(<ResearchSummary symbol="NVDA" />);
    fireEvent.click(screen.getByText('Summarise the evidence'));
    await screen.findByText('Demand held up.');
    const at = writtenLine()!.querySelector('time')!.getAttribute('datetime')!;
    expect(Date.parse(at)).toBeGreaterThanOrEqual(before);
    expect(Date.parse(at)).toBeLessThanOrEqual(Date.now());
    cleanup();
    render(<ResearchSummary symbol="NVDA" />);
    await screen.findByText('Demand held up.');
    expect(writtenLine()!.querySelector('time')!.getAttribute('datetime')).toBe(at);
  });

  it('gives no time for a summary kept before times were, or with one that cannot be read', async () => {
    for (const writtenAt of [undefined, 'yesterday']) {
      window.sessionStorage.setItem('lyra.researchSummary.v1.NVDA', JSON.stringify({ ...reply, writtenAt }));
      render(<ResearchSummary symbol="NVDA" />);
      await screen.findByText('Demand held up.');
      expect(writtenLine()).toBeNull();
      cleanup();
    }
  });
});
