// @vitest-environment jsdom
/** The lines under Home: where its figures are from, and which close. */
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { HomeFootLink, homeSourceLines, type HomeSourceOptions } from '@/components/simple/SimpleHome';
import { indexMove } from '@/components/simple/SimpleBook';
import { demoDashboardData } from '@/lib/demo-data';
import type { DashboardData, SignalRow } from '@/types/scanner';

// Saturday noon in Sydney: New York's last session is Friday 11 December.
const NOW = new Date('2026-12-12T01:00:00Z');
const row = (extra: Partial<SignalRow> = {}): SignalRow => ({
  ...demoDashboardData.signals[0]!, sample: false, scoredOn: 'daily', score: 70, priceDay: '2026-12-11', scoredDay: '2026-12-11', priceFinal: true, lastUpdated: '2026-12-11T23:00:00Z', ...extra,
});
const data = (signals: SignalRow[], extra: Partial<DashboardData> = {}): DashboardData => ({ ...demoDashboardData, mode: 'supabase', signals, portfolio: [], watchlist: [], ...extra });

describe('the lines under Home', () => {
  const lines = (signals: SignalRow[], extra: Partial<DashboardData> = {}, options: HomeSourceOptions = {}) => homeSourceLines(data(signals, extra), { now: NOW, ...options });
  const asx = (extra: Partial<SignalRow> = {}) => row({ symbol: 'BHP.AX', priceDay: '2026-12-11', scoredDay: '2026-12-11', ...extra });

  it('names the prices, their close and the scores, each once, when they share a close', () => {
    expect(lines([row(), row()])).toEqual(['Prices: Yahoo Finance', "Friday's close", 'Scores: Lyra']);
  });

  it('names each exchange once when New York and Sydney closed on different days', () => {
    // Saturday morning in Sydney is still Friday in New York: its rows are Thursday's, Sydney's are Friday's.
    const us = row({ priceDay: '2026-12-10', scoredDay: '2026-12-10' });
    expect(lines([us, asx(), us])).toEqual(['Prices: Yahoo Finance', 'Closes: US Thursday, ASX Friday', 'Scores: Lyra']);
  });

  it('names the closed exchange while the other is open', () => {
    const open = row({ priceFinal: false, priceDay: '2026-12-11', scoredDay: '2026-12-10' });
    expect(lines([open, asx()])[1]).toBe("US session open, ASX Friday's close");
    expect(lines([open, asx({ priceFinal: false })])[1]).toBe('Session open');
  });

  it('dates a row with no price day on its own exchange, not on New York', () => {
    // 3:30pm Friday in Sydney is 11:30pm Thursday in New York.
    const noDay = { priceDay: undefined, scoredDay: undefined, lastUpdated: '2026-12-11T04:30:00Z' };
    expect(lines([asx(noDay)])[1]).toBe("Friday's close");
    expect(lines([row(noDay)])[1]).toBe("Thursday's close");
  });

  // The live read failed, so the row is the scan's own: an hourly bar's stamp, and no word on whether its day had ended.
  it("calls a stored price the day's close only when its bar reached the close", () => {
    const stored = (lastUpdated: string, extra: Partial<SignalRow> = {}) => row({ priceDay: undefined, priceFinal: undefined, scoredDay: undefined, lastUpdated, ...extra });
    const midday = stored('2026-12-11T17:30:00Z');
    expect(lines([midday])[1]).toBe("Some from before Friday's close");
    expect(lines([stored('2026-12-11T20:30:00Z')])[1]).toBe("Friday's close");
    expect(lines([midday], {}, { now: new Date('2026-12-11T18:00:00Z') })[1]).toBe('Session open');
    expect(lines([midday, asx()])[1]).toBe("ASX Friday's close, US some from before Friday's close");
    // Noon in Sydney on Friday, read on Saturday.
    expect(lines([stored('2026-12-11T01:00:00Z', { symbol: 'BHP.AX' })])[1]).toBe("Some from before Friday's close");
    // Only the newest day is named, so an older row says nothing about it.
    expect(lines([stored('2026-12-10T17:30:00Z'), row()])[1]).toBe("Friday's close");
    expect(lines([row(), stored('2026-12-10T17:30:00Z')])[1]).toBe("Friday's close");
  });

  it('always names the scores, with their own close when it is not the prices', () => {
    expect(lines([row(), row({ scoredDay: '2026-12-10' })])[2]).toBe('Scores: Lyra, not all from one close');
    expect(lines([row({ scoredDay: '2026-12-10' }), row({ scoredDay: '2026-12-10' })])[2]).toBe('Scores: Lyra, Thu 10 Dec close');
    expect(lines([row({ scoredDay: undefined })])[2]).toBe('Scores: Lyra, close not recorded');
    const open = row({ priceFinal: false, scoredDay: '2026-12-10' });
    expect(lines([open, open])).toEqual(['Prices: Yahoo Finance', 'Session open', 'Scores: Lyra, Thu 10 Dec close']);
    expect(lines([open, row({ priceFinal: false, scoredDay: '2026-12-09' })])[2]).toBe('Scores: Lyra, not all from one close');
  });

  it('says nothing of scores when none is shown', () => {
    expect(lines([row({ score: null as unknown as number })])).toEqual(['Prices: Yahoo Finance', "Friday's close"]);
  });

  it('names every source of a price on the page: a holding, and a sample row kept apart from the book', () => {
    const portfolio = [{ ...demoDashboardData.portfolio[0]!, priceSource: 'EODHD' }];
    expect(lines([row()], { portfolio })[0]).toBe('Prices: Yahoo Finance and EODHD');
    expect(lines([row()], {}, { shown: [{ priceSource: 'EODHD' }, {}] })[0]).toBe('Prices: Yahoo Finance and EODHD');
  });

  it('speaks for the scanned prices alone where others are read on the device: Solo, and Mine on Look around', () => {
    expect(lines([row()], { mode: 'solo' })[0]).toBe('Scanned prices: Yahoo Finance');
    expect(lines([row()], {}, { onDevice: true })[0]).toBe('Scanned prices: Yahoo Finance');
  });

  it("names a sample's source as the sample's, never the scan's, when it is shown beside a visitor's own", () => {
    // Look around with the sample book and the visitor's own names, or the other way round.
    expect(lines([row()], {}, { onDevice: true, shown: [{ priceSource: 'EODHD' }, {}] })[0]).toBe('Scan and sample: Yahoo Finance and EODHD');
    expect(lines([row()], {}, { onDevice: true, shown: [{}] })[0]).toBe('Scan and sample: Yahoo Finance');
    expect(lines([row()], {}, { onDevice: true, shown: [] })[0]).toBe('Scanned prices: Yahoo Finance');
  });

  it('names no source over samples or a failed read', () => {
    expect(lines([row({ sample: true })])).toEqual([]);
    expect(lines([row()], { unavailable: true })).toEqual([]);
  });

  it('keeps every line short enough for one line of a 320 phone', () => {
    // 280px of room at 12px: about 40 letters in the widest font a phone falls back to.
    const us = row({ priceDay: '2026-12-02', scoredDay: '2026-12-01' });
    const worst = [
      ...lines([us, asx({ priceDay: '2026-12-03', scoredDay: '2026-11-30' })], { mode: 'solo' }, { shown: [{ priceSource: 'EODHD' }] }),
      ...lines([us], { mode: 'solo' }),
      ...lines([row({ priceFinal: false }), asx({ priceDay: '2026-12-02' })]),
    ];
    expect(worst).toContain('Closes: US Wed 2 Dec, ASX Thu 3 Dec');
    for (const line of worst) expect(line.length, line).toBeLessThanOrEqual(40);
  });

  const drawn = (also?: string[]) => {
    const page = document.createElement('div');
    page.innerHTML = renderToStaticMarkup(HomeFootLink({ data: data([row()]), also, now: NOW })).replace(/\u00a0/g, ' ');
    return [...page.querySelectorAll('p > span')];
  };

  it('draws each on a line of its own, then the sources of Ones to watch, then the research line', () => {
    const spans = drawn(['Filings: SEC', 'Contracts: USAspending']);
    expect(spans.map((span) => span.textContent)).toEqual(['Prices: Yahoo Finance', "Friday's close", 'Scores: Lyra', 'Filings: SEC · Contracts: USAspending', 'Research, not advice · How it works']);
    for (const span of spans) expect(span.className.split(' ')).toContain('block');
    expect(drawn().map((span) => span.textContent).join(' ')).not.toMatch(/SEC|USAspending/);
  });

  it('names those sources only while Ones to watch is on Home', () => {
    const [, , , reasons, research] = drawn(['Contracts: USAspending']);
    expect(reasons!.className).toContain('[body:not(:has([data-widget=setups]))_&]:hidden');
    expect(research!.className).not.toContain('hidden');
  });

  it('is the same number of lines whatever the markets are doing', () => {
    const us = row({ priceDay: '2026-12-10', scoredDay: '2026-12-09' });
    const states = [[row()], [us, asx()], [row({ priceFinal: false }), asx()], [row({ priceFinal: false })], [row({ scoredDay: undefined })]];
    expect(new Set(states.map((signals) => lines(signals).length))).toEqual(new Set([3]));
  });
});

describe('scores counted to a different close on each exchange', () => {
  it('names each exchange once, and claims no day when one exchange has several', () => {
    const us = row({ scoredDay: '2026-12-09', priceDay: '2026-12-10' });
    const asx = row({ symbol: 'BHP.AX', scoredDay: '2026-12-10' });
    expect(homeSourceLines(data([us, asx]), { now: NOW })[2]).toBe('Scores: Lyra, US Wednesday, ASX Thursday');
    expect(homeSourceLines(data([us, row({ scoredDay: '2026-12-10', priceDay: '2026-12-10' }), asx]), { now: NOW })[2]).toBe('Scores: Lyra, not all from one close');
  });
});

describe("the S&P 500's move beside the book", () => {
  it('carries its own day once that session has closed, and the day it was still moving on until then', () => {
    const market = { sp500ChangePct: 0.4, source: 'live' as const, days: { sp500: '2026-12-11' } };
    expect(indexMove(market, false)).toEqual({ pct: 0.4, sample: false, day: '2026-12-11' });
    expect(indexMove({ ...market, movingAt: { sp500: '2026-12-11T18:00:00Z' } }, false)).toEqual({ pct: 0.4, sample: false, movingDay: '2026-12-11' });
    // 1am on Saturday in UTC is still Friday in New York.
    expect(indexMove({ ...market, movingAt: { sp500: '2026-12-12T01:00:00Z' } }, false)).toMatchObject({ movingDay: '2026-12-11' });
    expect(indexMove({ ...market, days: undefined }, false)).toEqual({ pct: 0.4, sample: false });
  });
});
