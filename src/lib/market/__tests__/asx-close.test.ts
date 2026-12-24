/**
 * One day's move on the ASX needs the closes of two sessions in a row. The replies below are in the shape the
 * provider documents for its end-of-day call (date, open, high, low, close, adjusted_close, volume); they are
 * written for these tests, not recorded from the live feed.
 */
import { describe, expect, it } from 'vitest';
import { asxCloseWindow, assessAsxCloses, type AsxCloses } from '../asx-close';

const bar = (date: string, close: number, more: Record<string, unknown> = {}) =>
  ({ date, open: close - 0.3, high: close + 0.4, low: close - 0.5, close, adjusted_close: close - 2.1, volume: 5_412_880, ...more });

// Absolute instants: Sydney is UTC+11 in December and UTC+10 in July.
const at = (utc: string) => new Date(utc);

describe('which two ASX sessions a read expects', () => {
  it('expects the previous trading day before 6 pm Sydney, and the day itself from 6 pm', () => {
    expect(asxCloseWindow(at('2026-12-23T23:00:00Z'))).toEqual({ day: '2026-12-24', slot: 'day', session: '2026-12-23', previous: '2026-12-22' });
    expect(asxCloseWindow(at('2026-12-24T06:59:00Z'))).toMatchObject({ slot: 'day', session: '2026-12-23' });
    expect(asxCloseWindow(at('2026-12-24T07:00:00Z'))).toEqual({ day: '2026-12-24', slot: 'evening', session: '2026-12-24', previous: '2026-12-23' });
    // Winter: 6 pm Sydney is 08:00 UTC.
    expect(asxCloseWindow(at('2026-07-15T07:59:00Z'))).toMatchObject({ slot: 'day', session: '2026-07-14' });
    expect(asxCloseWindow(at('2026-07-15T08:00:00Z'))).toMatchObject({ slot: 'evening', session: '2026-07-15', previous: '2026-07-14' });
  });

  it('steps over a weekend and the Christmas holidays to the sessions on either side', () => {
    // Saturday evening and Monday morning both still expect Friday's close.
    expect(asxCloseWindow(at('2026-12-12T09:00:00Z'))).toMatchObject({ session: '2026-12-11', previous: '2026-12-10' });
    expect(asxCloseWindow(at('2026-12-13T22:00:00Z'))).toMatchObject({ day: '2026-12-14', session: '2026-12-11', previous: '2026-12-10' });
    // Tuesday 29 Dec, morning: 25 and 28 Dec are ASX holidays, so the last session was Thursday 24.
    expect(asxCloseWindow(at('2026-12-28T22:00:00Z'))).toMatchObject({ day: '2026-12-29', session: '2026-12-24', previous: '2026-12-23' });
    // That evening the pair is Tuesday against Thursday: five calendar days apart, one session apart.
    expect(asxCloseWindow(at('2026-12-29T08:00:00Z'))).toMatchObject({ session: '2026-12-29', previous: '2026-12-24' });
    // Across New Year's Day.
    expect(asxCloseWindow(at('2027-01-03T23:00:00Z'))).toMatchObject({ day: '2027-01-04', session: '2026-12-31', previous: '2026-12-30' });
  });

  it('names no sessions outside the days the ASX calendar is known for', () => {
    expect(asxCloseWindow(at('2026-01-02T01:00:00Z'))).toBeNull();
    expect(asxCloseWindow(at('2028-01-03T01:00:00Z'))).toBeNull();
    expect(asxCloseWindow(new Date(Number.NaN))).toBeNull();
  });
});

describe('reading a reply against the two sessions', () => {
  const window = asxCloseWindow(at('2026-12-11T10:00:00Z'))!; // Friday evening: 11 Dec against 10 Dec.
  const READ = '2026-12-11T10:00:00.000Z';
  const assess = (rows: unknown, last?: AsxCloses) => assessAsxCloses('BHP.AX', window, rows, READ, last);

  it('accepts exactly the two sessions, whatever order they come in', () => {
    expect(assess([bar('2026-12-11', 41.75), bar('2026-12-10', 41.2)])).toEqual({
      closes: {
        symbol: 'BHP.AX', readAt: READ,
        latest: { session: '2026-12-11', close: 41.75, firstSeenAt: READ },
        prior: { session: '2026-12-10', close: 41.2, firstSeenAt: READ },
      },
    });
  });

  it('refuses a pair with a session missing between them, which the old five-day allowance let through', () => {
    // Wednesday and Friday are two days apart, and Thursday traded.
    expect(assess([bar('2026-12-09', 40.9), bar('2026-12-11', 41.75)])).toEqual({ refused: 'missing-prior' });
    expect(assess([bar('2026-12-09', 40.9), bar('2026-12-10', 41.2)])).toEqual({ refused: 'missing-latest' });
  });

  it.each([
    ['unavailable', null],
    ['unavailable', undefined],
    ['malformed', { date: '2026-12-11', close: 41.75 }],
    ['malformed', 'Unauthenticated'],
    ['empty', []],
    ['malformed', [bar('2026-12-11', 41.75), { close: 41.2 }]],
    ['malformed', [bar('2026-12-11', 41.75), bar('2026-02-30', 41.2)]],
    ['malformed', [bar('2026-12-11', 41.75), null]],
    ['duplicate', [bar('2026-12-10', 41.2), bar('2026-12-11', 41.75), bar('2026-12-11', 41.8)]],
    ['wrong-listing', [bar('2026-12-10', 41.2), bar('2026-12-11', 41.75, { code: 'BHP.US' })]],
    ['wrong-listing', [bar('2026-12-10', 41.2), bar('2026-12-11', 41.75, { currency: 'USD' })]],
    ['invalid-close', [bar('2026-12-10', 41.2), bar('2026-12-11', 0)]],
    ['invalid-close', [bar('2026-12-10', 41.2), bar('2026-12-11', 41.75, { close: '41.75' })]],
    ['invalid-close', [bar('2026-12-10', Number.NaN), bar('2026-12-11', 41.75)]],
  ])('refuses as %s', (refused, rows) => {
    expect(assess(rows)).toEqual({ refused });
  });

  it('refuses a bar dated on a day the calendar says the ASX was shut', () => {
    const afterChristmas = asxCloseWindow(at('2026-12-29T08:00:00Z'))!; // 29 Dec against 24 Dec.
    const rows = [bar('2026-12-24', 40), bar('2026-12-28', 40.2), bar('2026-12-29', 40.6)];
    expect(assessAsxCloses('BHP.AX', afterChristmas, rows, READ)).toEqual({ refused: 'unexpected-session' });
    expect(assessAsxCloses('BHP.AX', afterChristmas, [rows[0], rows[2]], READ)).toMatchObject({ closes: { latest: { close: 40.6 }, prior: { close: 40 } } });
  });

  it('leaves bars outside the two sessions out of it', () => {
    expect(assess([bar('2026-12-08', 39), bar('2026-12-10', 41.2), bar('2026-12-11', 41.75), bar('2026-12-14', 99)])).toMatchObject({ closes: { latest: { close: 41.75 } } });
  });

  it('keeps when a close was first read, and the first value when the provider later changes it', () => {
    const morning = '2026-12-10T22:00:00.000Z';
    const first = assessAsxCloses('BHP.AX', asxCloseWindow(at(morning))!, [bar('2026-12-09', 40.9), bar('2026-12-10', 41.2)], morning) as { closes: AsxCloses };
    // The evening read gives 10 Dec again, unchanged: its first sighting stands.
    const evening = assess([bar('2026-12-10', 41.2), bar('2026-12-11', 41.75)], first.closes) as { closes: AsxCloses };
    expect(evening.closes.prior).toEqual({ session: '2026-12-10', close: 41.2, firstSeenAt: morning });
    expect(evening.closes.latest.firstSeenAt).toBe(READ);

    // The provider restates 10 Dec twice. The figure follows it; the first value read stays on record.
    const restated = assess([bar('2026-12-10', 41.25), bar('2026-12-11', 41.75)], first.closes) as { closes: AsxCloses };
    expect(restated.closes.prior).toEqual({ session: '2026-12-10', close: 41.25, firstSeenAt: morning, revision: { from: 41.2, seenAt: READ } });
    const later = '2026-12-11T11:00:00.000Z';
    const again = assessAsxCloses('BHP.AX', window, [bar('2026-12-10', 41.3), bar('2026-12-11', 41.75)], later, restated.closes) as { closes: AsxCloses };
    expect(again.closes.prior).toEqual({ session: '2026-12-10', close: 41.3, firstSeenAt: morning, revision: { from: 41.2, seenAt: later } });
  });

  it('takes no history from another symbol or from a read dated after this one', () => {
    const other: AsxCloses = { symbol: 'CBA.AX', readAt: '2026-12-10T22:00:00.000Z', latest: { session: '2026-12-10', close: 158, firstSeenAt: '2026-12-10T22:00:00.000Z' }, prior: { session: '2026-12-09', close: 157, firstSeenAt: '2026-12-10T22:00:00.000Z' } };
    const rows = [bar('2026-12-10', 41.2), bar('2026-12-11', 41.75)];
    expect((assess(rows, other) as { closes: AsxCloses }).closes.prior).toEqual({ session: '2026-12-10', close: 41.2, firstSeenAt: READ });
    const future = { ...other, symbol: 'BHP.AX', readAt: '2026-12-12T00:00:00.000Z' };
    expect((assess(rows, future) as { closes: AsxCloses }).closes.prior.firstSeenAt).toBe(READ);
  });
});
