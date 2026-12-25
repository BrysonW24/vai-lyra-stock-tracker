import { describe, expect, it } from 'vitest';
import type { DayBar, DayBarsRead } from '@/lib/market/day-bars';
import { candlesFrom, changeWords, markWords, mondayOf, priceMarks, priceWords, sharesWords, weekSlots } from '../candles';

function weekdays(first: string, last: string): string[] {
  const days: string[] = [];
  for (let at = Date.parse(`${first}T00:00:00Z`); at <= Date.parse(`${last}T00:00:00Z`); at += 86_400_000) {
    const day = new Date(at);
    if (day.getUTCDay() !== 0 && day.getUTCDay() !== 6) days.push(day.toISOString().slice(0, 10));
  }
  return days;
}
/** Northwind Robotics, a made-up company: opens at 100, trades 98 to 104, closes at 102, a million shares a day. */
const bar = (date: string, over: Partial<DayBar> = {}): DayBar => ({ date, close: 102, range: { open: 100, high: 104, low: 98 }, sharesTraded: 1_000_000, ...over });
const read = (days: DayBar[], over: Partial<Extract<DayBarsRead, { status: 'read' }>> = {}): DayBarsRead => ({ status: 'read', days, currency: 'USD', firstTraded: '2015-01-02', lastDayFinished: true, from: days[0]!.date, daysWithoutRange: days.filter((day) => !day.range).length, ...over });
const ready = (value: ReturnType<typeof candlesFrom>) => {
  if (value.status !== 'read') throw new Error('not read');
  return value;
};
// Wednesday 23 Dec 2026, 10pm in New York.
const NOW = new Date('2026-12-24T03:00:00Z');
const YEAR = weekdays('2025-12-23', '2026-12-23').map((date) => bar(date));

describe('the bars of each span', () => {
  it('draws a bar a day over one and three months and a bar a week over a year, and says which', () => {
    const { views } = ready(candlesFrom(read(YEAR), [], NOW));
    expect(views.map((view) => [view.span, view.note])).toEqual([['1M', 'Each bar is 1 day'], ['3M', 'Each bar is 1 day'], ['1Y', 'Each bar is 1 week']]);
    expect(views[0]!.slots[0]!.name).toBe('Mon 23 Nov');
    expect(views[0]!.slots.at(-1)!.name).toBe('Wed 23 Dec');
    expect(views[1]!.slots.length).toBeLessThanOrEqual(67);
    expect(views[2]!.slots.length).toBeLessThanOrEqual(53);
    expect(views[0]!.days).toEqual(['23 Nov', '8 Dec', '23 Dec']);
    expect(views[2]!.days).toEqual(['Dec 2025', 'Jun', 'Dec']);
  });

  it('gives a new listing its few bars, and only the spans its prices reach past', () => {
    const { views } = ready(candlesFrom(read(weekdays('2026-12-18', '2026-12-23').map((date) => bar(date)), { firstTraded: '2026-12-18' }), [], NOW));
    expect(views.map((view) => view.span)).toEqual(['1M']);
    expect(views[0]!.note).toBe('4 days of prices so far, 1 bar a day');
    expect(views[0]!.days).toEqual(['18 Dec', '23 Dec']);
    const twoMonths = ready(candlesFrom(read(weekdays('2026-10-20', '2026-12-23').map((date) => bar(date)), { firstTraded: '2026-10-20' }), [], NOW));
    expect(twoMonths.views.map((view) => view.span)).toEqual(['1M', '3M']);
  });
});

describe('a week from its days', () => {
  it('opens at its first day, closes at its last, and holds every price between', () => {
    const days = [
      bar('2026-12-07', { range: { open: 100, high: 105, low: 99 }, close: 104 }),
      bar('2026-12-08', { range: { open: 104, high: 111, low: 103 }, close: 108 }),
      bar('2026-12-09', { range: { open: 108, high: 109, low: 90 }, close: 95 }),
      bar('2026-12-10', { range: { open: 95, high: 97, low: 94 }, close: 96 }),
      bar('2026-12-11', { range: { open: 96, high: 98, low: 95 }, close: 97 }),
    ];
    expect(weekSlots(days, true, '2015-01-02')).toEqual([
      { from: '2026-12-07', to: '2026-12-11', name: 'Week of 7 Dec', range: { open: 100, high: 111, low: 90 }, close: 97, shares: 5_000_000, change: null, soFar: false },
    ]);
  });

  it('leaves out a first week it only has part of, but keeps the week a stock first traded', () => {
    const days = weekdays('2026-12-09', '2026-12-18').map((date) => bar(date));
    expect(weekSlots(days, true, '2015-01-02').map((week) => week.name)).toEqual(['Week of 14 Dec']);
    expect(weekSlots(days, true, '2026-12-09').map((week) => week.name)).toEqual(['Week of 7 Dec', 'Week of 14 Dec']);
  });

  it('keeps a short holiday week, and measures its change from the week before', () => {
    const days = [...weekdays('2026-11-16', '2026-11-20').map((date) => bar(date, { close: 100 })), ...['2026-11-23', '2026-11-24', '2026-11-25', '2026-11-27'].map((date) => bar(date, { close: 103 }))];
    const [, short] = weekSlots(days, true, '2015-01-02');
    expect(short).toMatchObject({ from: '2026-11-23', to: '2026-11-27', soFar: false, shares: 4_000_000 });
    expect(short!.change).toBeCloseTo(3);
  });

  it('says a week is so far until its Friday has closed', () => {
    const upTo = (last: string, finished: boolean) => weekSlots(weekdays('2026-12-14', last).map((date) => bar(date)), finished, '2015-01-02').at(-1)!.soFar;
    expect(upTo('2026-12-23', true)).toBe(true);
    expect(upTo('2026-12-18', false)).toBe(true);
    expect(upTo('2026-12-18', true)).toBe(false);
  });

  it('starts a week on its Monday, a Sunday belonging to the week before', () => {
    expect([mondayOf('2026-12-20'), mondayOf('2026-12-21'), mondayOf('2027-01-01')]).toEqual(['2026-12-14', '2026-12-21', '2026-12-28']);
  });
});

describe('a day the source sent only a close for', () => {
  it('keeps its place with no bar, takes its week with it, and is counted out loud', () => {
    const days = YEAR.map((day) => (day.date === '2026-12-01' ? { ...day, range: null } : day));
    const { views } = ready(candlesFrom(read(days), [], NOW));
    const place = views[0]!.slots.findIndex((slot) => slot.from === '2026-12-01');
    expect(views[0]!.slots[place]).toMatchObject({ range: null, close: 102 });
    expect(views[0]!.missing).toBe('Tue 1 Dec has no bar: the open, high and low did not come.');
    expect(views[2]!.missing).toBe('The week of 30 Nov has no bar: the open, high and low did not come.');
    const two = ready(candlesFrom(read(days.map((day) => (day.date === '2026-12-02' ? { ...day, range: null } : day))), [], NOW));
    expect(two.views[0]!.missing).toBe('2 days have no bar: the open, high and low did not come.');
  });

  it('offers no candles when every day is like that', () => {
    expect(ready(candlesFrom(read(YEAR.map((day) => ({ ...day, range: null }))), [], NOW)).views).toEqual([]);
  });

  it('tells a failed read from a name with no prices', () => {
    expect(candlesFrom({ status: 'unread' })).toEqual({ status: 'unread' });
    expect(ready(candlesFrom({ status: 'none' })).views).toEqual([]);
  });
});

describe('the words over the chart', () => {
  it('names the day of the last close, and says today only while it is still trading', () => {
    const days = YEAR.map((day) => (day.date === '2026-12-23' ? { ...day, close: 103.836 } : day));
    expect(ready(candlesFrom(read(days), [], NOW))).toMatchObject({ price: 'US$103.84', change: { text: '+1.8% on Wednesday', tone: 'up' }, soFar: false });
    expect(ready(candlesFrom(read(days, { lastDayFinished: false }), [], NOW))).toMatchObject({ change: { text: '+1.8% today' }, soFar: true });
  });

  it('has no change on a first day, rather than a nought', () => {
    expect(ready(candlesFrom(read([bar('2026-12-23')], { firstTraded: '2026-12-23' }), [], NOW)).change).toBeNull();
  });

  it('leaves the day so far out of the usual shares traded', () => {
    const days = YEAR.map((day) => (day.date === '2026-12-23' ? { ...day, sharesTraded: 9 } : day));
    const { views } = ready(candlesFrom(read(days, { lastDayFinished: false }), [], NOW));
    expect(views[0]!.usual).toEqual({ label: 'Usual this month', shares: 1_000_000 });
    expect(views[2]!.usual).toEqual({ label: 'Usual week', shares: 5_000_000 });
  });

  it('writes a price of cents in full, and a price in an unnamed currency as a plain figure', () => {
    expect([priceWords(0.045, 'AUD'), priceWords(0.5, 'USD'), priceWords(182.4, 'USD'), priceWords(2345, 'unknown'), priceWords(0.000008, 'USD')]).toEqual(['A$0.045', 'US$0.50', 'US$182.40', '2,345.00', 'US$0.000008']);
  });

  it('rounds first and picks the unit after', () => {
    expect([412, 850_000, 999_600, 21_400_000, 299_000_000, 999_600_000, 1_700_000_000].map(sharesWords)).toEqual(['412', '850k', '1m', '21m', '299m', '1bn', '1.7bn']);
    expect([changeWords(2.46), changeWords(-0.04), changeWords(-3)]).toEqual([{ text: '+2.5%', tone: 'up' }, { text: '0.0%', tone: 'flat' }, { text: '-3.0%', tone: 'down' }]);
  });
});

describe('the price scale', () => {
  it('uses round prices that hold every bar', () => {
    expect(priceMarks(174.8, 185)).toEqual([185, 182.5, 180, 177.5, 175, 172.5]);
    for (const [low, high] of [[0.041, 0.052], [3.2, 9.7], [98, 104], [61_000, 97_400], [50, 50]] as const) {
      const marks = priceMarks(low, high);
      expect(marks[0]!).toBeGreaterThanOrEqual(high);
      expect(marks.at(-1)!).toBeLessThanOrEqual(low);
      expect(marks.length).toBeGreaterThanOrEqual(2);
      expect(marks.length).toBeLessThanOrEqual(6);
      expect(new Set(marks.map((mark) => markWords(mark, marks))).size).toBe(marks.length);
    }
  });
});

describe('the numbered dots on the bars', () => {
  const dots = [{ number: 1, session: '2026-04-29', title: 'An officer bought', detail: '29 Apr' }, { number: 2, session: '2026-12-03', title: 'A director bought', detail: '3 Dec' }];
  it('puts each on its own day, or on the week that holds it, and leaves out one the span does not reach', () => {
    const { views } = ready(candlesFrom(read(YEAR), dots, NOW));
    expect(views[0]!.pins.map((pin) => [pin.number, views[0]!.slots[pin.at]!.name])).toEqual([[2, 'Thu 3 Dec']]);
    expect(views[2]!.pins.map((pin) => [pin.number, views[2]!.slots[pin.at]!.name])).toEqual([[1, 'Week of 27 Apr'], [2, 'Week of 30 Nov']]);
  });
});
