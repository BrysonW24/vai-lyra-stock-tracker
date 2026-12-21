import { describe, expect, it } from 'vitest';
import { encodeCursor, exchangeTime, firstPerNameDay, pageAfter, toListRow, type SignalOutcomeDbRow } from '@/lib/track-record-signals';

const row = (id: string, symbol: string, time: string, extra: Partial<SignalOutcomeDbRow> = {}): SignalOutcomeDbRow => ({
  id, symbol, signal_candle_time: time, signal_status: 'strong_setup', signal_score: 80,
  return_1d: null, return_5d: null, return_20d: null, return_60d: null, ...extra,
});

describe('the first signal per name per exchange trading day', () => {
  it('keeps the earliest of a day and drops the repeats, newest day first', () => {
    const kept = firstPerNameDay([
      row('c', 'NVDA', '2026-12-10T19:00:00Z'), // 14:00 New York, same day as b
      row('b', 'NVDA', '2026-12-10T15:00:00Z'), // 10:00 New York: the first of that day
      row('a', 'NVDA', '2026-12-09T15:00:00Z'),
      row('d', 'AMD', '2026-12-10T16:00:00Z'),
    ]);
    expect(kept.map((r) => r.id)).toEqual(['d', 'b', 'a']);
  });

  it('reads the day in the exchange zone: 02:00Z and 20:00Z the same UTC day are different New York days, and the same Sydney day for .AX', () => {
    // 2026-12-10T02:00Z is 21:00 on 9 Dec in New York; 20:00Z is 15:00 on 10 Dec there: two days.
    expect(firstPerNameDay([row('a', 'NVDA', '2026-12-10T02:00:00Z'), row('b', 'NVDA', '2026-12-10T20:00:00Z')])).toHaveLength(2);
    // Sydney: 02:00Z is 13:00 and 20:00Z is 07:00 the next day (11 Dec): also two days. 03:00Z and 05:00Z are one.
    expect(firstPerNameDay([row('a', 'CBA.AX', '2026-12-10T03:00:00Z'), row('b', 'CBA.AX', '2026-12-10T05:00:00Z')]).map((r) => r.id)).toEqual(['a']);
    expect(firstPerNameDay([row('a', 'CBA.AX', '2026-12-10T03:00:00Z'), row('b', 'CBA.AX', '2026-12-10T20:00:00Z')])).toHaveLength(2);
  });
});

describe('a list row', () => {
  it('marks a win only above 0.3% and says "not yet" (null) for an unresolved horizon', () => {
    const r = toListRow(row('a', 'NVDA', '2026-12-10T15:00:00Z', { return_1d: 0.1, return_5d: 0.3, return_20d: 4.2, return_60d: null, entry_price: 120.5 }));
    expect(r.periods).toEqual([
      { horizon: '1d', returnPct: 0.1, win: false },
      { horizon: '5d', returnPct: 0.3, win: false },
      { horizon: '20d', returnPct: 4.2, win: true },
      { horizon: '60d', returnPct: null, win: null },
    ]);
    expect(r.entryPrice).toBe(120.5);
    expect(toListRow(row('b', 'NVDA', '2026-12-10T15:00:00Z')).entryPrice).toBeNull();
    expect(r.band).toBe('strong_setup');
    expect(r.score).toBe(80);
  });

  it('writes the time in the exchange zone', () => {
    expect(exchangeTime('2026-12-10T20:00:00Z', 'NVDA')).toBe('Thu 10 Dec 15:00 New York');
    expect(exchangeTime('2026-12-10T05:00:00Z', 'CBA.AX')).toBe('Thu 10 Dec 16:00 Sydney');
  });
});

describe('the cursor', () => {
  const rows = ['a', 'b', 'c', 'd', 'e'].map((id, i) => row(id, `S${i}`, `2026-12-1${5 - i}T15:00:00Z`));
  it('walks the list in pages without repeating or skipping, then ends', () => {
    const first = pageAfter(rows, null, 2);
    expect(first.page.map((r) => r.id)).toEqual(['a', 'b']);
    const second = pageAfter(rows, first.nextCursor, 2);
    expect(second.page.map((r) => r.id)).toEqual(['c', 'd']);
    const third = pageAfter(rows, second.nextCursor, 2);
    expect(third.page.map((r) => r.id)).toEqual(['e']);
    expect(third.nextCursor).toBeNull();
  });
  it('starts again from the top for an unreadable cursor, and ends for one past the last row', () => {
    expect(pageAfter(rows, 'nonsense', 2).page.map((r) => r.id)).toEqual(['a', 'b']);
    expect(pageAfter(rows, encodeCursor(rows[4]), 2).page).toEqual([]);
  });
});
