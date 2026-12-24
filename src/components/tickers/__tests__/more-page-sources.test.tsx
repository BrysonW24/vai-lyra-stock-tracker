// @vitest-environment jsdom
/** On a stock's More page the earnings date, the score and a written summary each say where they are from, and nothing is guessed. */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ResearchSummary } from '@/components/tickers/ResearchSummary';
import { SetupScorecard } from '@/components/tickers/SetupScorecard';
import { NextCatalyst } from '@/components/tickers/TickerInsightsPanel';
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
