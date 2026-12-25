// @vitest-environment jsdom
/** A price still moving gives its own time on the World board, so it is never taken for that day's close. */
import { cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WorldBoardView } from '@/components/updates/WorldBoardView';
import { buildWorldSnapshot, type DailyBars } from '@/lib/world/compute';
import { parseChart } from '@/lib/world/fetch';

/** 9:15am on Thursday 24 December in New York, 1:15am on Friday in Sydney. */
const NOW = Date.parse('2026-12-24T14:15:00Z');
const TRADED = Date.parse('2026-12-24T14:05:00Z') / 1000;
const midnights = ['2026-12-22', '2026-12-23', '2026-12-24'].map((day) => Date.parse(`${day}T05:00:00Z`) / 1000);

/** What Yahoo answers for a future: the day's bar holds the latest price. */
const chart = (closes: number[]) => ({
  chart: { result: [{ meta: { exchangeTimezoneName: 'America/New_York', regularMarketPrice: closes.at(-1), regularMarketTime: TRADED }, timestamp: midnights, indicators: { quote: [{ close: closes }] } }] },
});
const board = (nowMs: number, bars: Record<string, DailyBars>) => buildWorldSnapshot(new Map(Object.entries(bars)), nowMs);
const goldRow = (container: HTMLElement) => [...container.querySelectorAll('li')].map((row) => row.textContent ?? '').find((text) => text.startsWith('Gold'));

beforeEach(() => {
  vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockReturnValue({ timeZone: 'Australia/Sydney', locale: 'en-AU', calendar: 'gregory', numberingSystem: 'latn' } as Intl.ResolvedDateTimeFormatOptions);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('gold on the World board', () => {
  const live = parseChart(chart([3607.3, 3618.6, 3652]))!;

  it('gives the time of its last trade while its day is still going', () => {
    const { container } = render(<WorldBoardView snapshot={board(NOW, { 'GC=F': live })} open />);
    expect(goldRow(container)).toContain('3,652');
    expect(goldRow(container)).toMatch(/at 25 Dec, 1:05.am Sydney time/);
  });

  it('gives no time once the day has finished in New York', () => {
    const { container } = render(<WorldBoardView snapshot={board(Date.parse('2026-12-25T05:01:00Z'), { 'GC=F': live })} open />);
    expect(goldRow(container)).toContain('3,652');
    expect(goldRow(container)).not.toContain('Sydney time');
  });

  it('gives no time to a recorded close', () => {
    const recorded: DailyBars = { closes: [3607.3, 3618.6], times: ['2026-12-22', '2026-12-23'].map((day) => Date.parse(`${day}T12:00:00Z`) / 1000), timezone: 'UTC', period: null };
    const { container } = render(<WorldBoardView snapshot={board(NOW, { 'GC=F': recorded })} open />);
    expect(goldRow(container)).toContain('3,619');
    expect(goldRow(container)).not.toContain('Sydney time');
  });

  it('gives the time beside the Australian dollar on the closed card too', () => {
    const { container } = render(<WorldBoardView snapshot={board(NOW, { 'AUDUSD=X': parseChart(chart([0.6494, 0.6505, 0.6526]))! })} open />);
    expect(container.querySelector('summary .text-xs, details details summary')?.textContent).toMatch(/AUD\/USD 0\.6526 at 25 Dec, 1:05.am Sydney time · Thu, 24 Dec unless dated/);
  });
});
