/** The two lines behind "Did it pay?": measured from the price kept at the buy, and never made up. */
import { describe, expect, it } from 'vitest';
import type { DailyCloses } from '@/lib/market/daily-closes';
import { priceLine, rangeFor, unlessItDisagrees } from '../did-it-pay-prices';

const closes = (days: Record<string, number>, lastDayFinished = true): DailyCloses => ({ dates: Object.keys(days), closes: Object.values(days), lastDayFinished });
const BOUGHT = { on: '2026-12-15', price: 200 };
const WEEK = closes({ '2026-12-14': 190, '2026-12-15': 198, '2026-12-16': 210, '2026-12-17': 190, '2026-12-18': 208.4 });

describe('one line from the price paid', () => {
  it("starts at nought on the day the price is from, at the price paid and not that day's close, then goes a day at a time", () => {
    expect(priceLine('TXN', BOUGHT, WEEK, [])).toEqual({
      state: 'ready',
      symbol: 'TXN',
      source: 'Yahoo Finance',
      from: { on: '2026-12-15', price: 200 },
      points: [
        { on: '2026-12-15', price: 200, pct: 0 },
        { on: '2026-12-16', price: 210, pct: 5 },
        { on: '2026-12-17', price: 190, pct: -5 },
        { on: '2026-12-18', price: 208.4, pct: 4.2 },
      ],
      to: '2026-12-18',
      lastDayFinished: true,
    });
  });

  it('puts the price paid into the shares of today, so a 10-for-1 split is not a 90% fall', () => {
    const line = priceLine('NVDA', { on: '2026-12-15', price: 2000 }, WEEK, [{ date: '2026-12-16', factor: 10, label: '10-for-1' }]);
    expect(line).toMatchObject({ state: 'ready', from: { price: 200 } });
    expect(line.state === 'ready' && line.points.map((point) => point.pct)).toEqual([0, 5, -5, 4.2]);
  });

  it('leaves alone a split from before the buy, or on the day the price is from', () => {
    const before = [{ date: '2026-12-15', factor: 10, label: '10-for-1' }, { date: '2020-08-31', factor: 4, label: '4-for-1' }];
    expect(priceLine('TXN', BOUGHT, WEEK, before)).toEqual(priceLine('TXN', BOUGHT, WEEK, []));
  });

  it('shows no line when the splits are not known, because a fall could be one', () => {
    expect(priceLine('TXN', BOUGHT, WEEK, null)).toEqual({ state: 'no_price', symbol: 'TXN', why: 'not_read' });
  });

  it('shows no line when the closes were restated for a split the list does not have yet', () => {
    expect(priceLine('NVDA', { on: '2026-12-15', price: 2000 }, WEEK, [])).toEqual({ state: 'no_price', symbol: 'NVDA', why: 'no_match' });
  });

  it('shows no line when the source did not answer, or its history starts after the buy', () => {
    const none = { state: 'no_price', symbol: 'QQQ', why: 'not_read' };
    expect(priceLine('QQQ', BOUGHT, null, [])).toEqual(none);
    expect(priceLine('QQQ', BOUGHT, closes({ '2026-12-16': 600, '2026-12-17': 606 }), [])).toEqual(none);
  });

  it('is the price paid alone until a day has traded after it', () => {
    const line = priceLine('TXN', { on: '2026-12-18', price: 208 }, closes({ '2026-12-17': 190, '2026-12-18': 208.4 }, false), []);
    expect(line).toMatchObject({ state: 'ready', points: [{ on: '2026-12-18', price: 208, pct: 0 }], to: '2026-12-18', lastDayFinished: true });
  });

  it('says when the last point is from a session still open', () => {
    expect(priceLine('TXN', BOUGHT, { ...WEEK, lastDayFinished: false }, [])).toMatchObject({ to: '2026-12-18', lastDayFinished: false });
  });
});

describe('beside the results Lyra kept', () => {
  const noMatch = { state: 'no_price', symbol: 'TXN', why: 'no_match' };
  // The same week after a 5-for-4 split nobody has listed yet: every close four fifths of what it was.
  const restated = closes(Object.fromEntries(WEEK.dates.map((day, at) => [day, WEEK.closes[at]! / 1.25])));

  it('draws the line when it agrees, a corrected close and a day with no close included', () => {
    const line = priceLine('TXN', BOUGHT, WEEK, []);
    expect(unlessItDisagrees(line, [])).toBe(line);
    expect(unlessItDisagrees(line, [{ on: '2026-12-18', pct: 4.2 }])).toBe(line);
    expect(unlessItDisagrees(line, [{ on: '2026-12-18', pct: 3.1 }])).toBe(line);
    expect(unlessItDisagrees(line, [{ on: '2026-12-22', pct: 40 }])).toBe(line);
  });

  it('shows no line for a small split the day of the buy cannot tell from a hard day', () => {
    const line = priceLine('TXN', BOUGHT, restated, []);
    expect(line.state).toBe('ready');
    expect(unlessItDisagrees(line, [{ on: '2026-12-18', pct: 4.2 }])).toEqual(noMatch);
  });

  it('asks every kept result, not only the last', () => {
    const line = priceLine('TXN', BOUGHT, WEEK, []);
    expect(unlessItDisagrees(line, [{ on: '2026-12-17', pct: 20 }, { on: '2026-12-18', pct: 4.2 }])).toEqual(noMatch);
  });

  it('passes on a line that could not be read as it is', () => {
    const none = priceLine('TXN', BOUGHT, null, []);
    expect(unlessItDisagrees(none, [{ on: '2026-12-18', pct: 4.2 }])).toBe(none);
  });
});

describe('how far back is asked for', () => {
  it('is a year, and five only for a buy a year would not reach', () => {
    const now = new Date('2026-12-25T12:00:00Z');
    expect(rangeFor('2026-09-28', now)).toBe('1y');
    expect(rangeFor('2026-01-05', now)).toBe('1y');
    expect(rangeFor('2025-12-26', now)).toBe('5y');
  });
});
