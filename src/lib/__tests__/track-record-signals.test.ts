import { describe, expect, it } from 'vitest';
import { CHUNK_ROWS, chunkFor, decodeCursor, encodeCursor, exchangeTime, firstPerNameDay, fromCompact, pageAfter, toCompact, toListRow, type SignalOutcomeDbRow } from '@/lib/track-record-signals';

const row = (id: string, symbol: string, time: string, extra: Partial<SignalOutcomeDbRow> = {}): SignalOutcomeDbRow => ({
  id, symbol, signal_candle_time: time, signal_status: 'strong_setup', signal_score: 80,
  return_1d: null, return_5d: null, return_20d: null, return_60d: null, ...extra,
});

describe('the first signal per name per band per exchange trading day', () => {
  it('gives a name that turns strong later the same day its own row, the same as filtering by band first', () => {
    const rows = [
      row('w', 'AMD', '2026-12-10T14:30:00Z', { signal_status: 'watchlist_setup' }),
      row('s', 'AMD', '2026-12-10T17:30:00Z', { signal_status: 'strong_setup' }),
    ];
    expect(firstPerNameDay(rows).map((r) => r.id)).toEqual(['s', 'w']);
    expect(firstPerNameDay(rows.filter((r) => r.signal_status === 'strong_setup')).map((r) => r.id)).toEqual(['s']);
  });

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

describe('the cursor in a query string, and the cached chunks', () => {
  it('is URL-safe for a time written with "+00:00", and reads back exactly', () => {
    const position = row('a', 'NVDA', '2026-12-10T15:00:00.123+00:00');
    const cursor = encodeCursor(position);
    expect(cursor).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(new URLSearchParams(`cursor=${cursor}`).get('cursor')).toBe(cursor);
    expect(decodeCursor(cursor)).toEqual({ signal_candle_time: position.signal_candle_time, id: 'a' });
  });
  it('keeps a chunk of compact rows far under the 500 KB a page view may pull, even two at a time', () => {
    const chunk = Array.from({ length: CHUNK_ROWS }, () => toCompact(row('3f2b8c1e-9a4d-4e6f-8b2a-1c5d7e9f0a3b', 'BRK.B.AX', '2026-12-10T15:00:00.123456+00:00', { signal_status: 'watchlist_setup', signal_score: 82.123456, return_1d: -12.345678901234, return_5d: 12.345678901234, return_20d: 12.345678901234, return_60d: 12.345678901234, entry_price: 1234.567890123 })));
    expect(JSON.stringify(chunk).length * 2).toBeLessThan(500_000);
    expect(fromCompact(chunk[0]).entry_price).toBe(1234.567890123);
  });
  it('finds the chunk a cursor carries on in', () => {
    const index = { gen: 'g', total: 3000, heads: [['2026-12-10T00:00:00Z', 'a'], ['2026-12-05T00:00:00Z', 'b'], ['2026-12-01T00:00:00Z', 'c']] as [string, string][] };
    expect(chunkFor(index, null)).toBe(0);
    expect(chunkFor(index, encodeCursor(row('x', 'S', '2026-12-07T00:00:00Z')))).toBe(0);
    expect(chunkFor(index, encodeCursor(row('b', 'S', '2026-12-05T00:00:00Z')))).toBe(1);
    expect(chunkFor(index, encodeCursor(row('x', 'S', '2026-11-30T00:00:00Z')))).toBe(2);
  });
});
