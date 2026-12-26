/**
 * When the newest daily bar counts as a finished session, on the exchange's own days. While a session runs, and
 * after it, Yahoo stamps that bar with its latest trade, not its open. An ASX bar stamped at the 4:10pm close is a
 * day later in New York than its own 10am open, so by New York days it read as open until about 10:50pm Sydney.
 */
import { describe, expect, it } from 'vitest';
import { lastBarIsFinal, sessionBehind } from '@/lib/live-signals';

const at = (iso: string) => Date.parse(iso) / 1000;
const bar = (stamp: string, start: string, end: string, zone: string | null) => ({ time: [at(stamp)], period: { start: at(start), end: at(end) }, zone });

describe('an ASX session, by Sydney days', () => {
  // The same clock times in Sydney: 10am open and 4pm bell, in summer time (UTC+11) and winter time (UTC+10).
  const SEASONS = [
    { season: 'summer, Thu 10 Dec 2026', open: '2026-12-09T23:00:00Z', bell: '2026-12-10T05:00:00Z', midday: '2026-12-10T02:55:00Z', auction: '2026-12-10T05:10:00Z', at2pm: '2026-12-10T03:00:00Z', at411pm: '2026-12-10T05:11:00Z', at429pm: '2026-12-10T05:29:00Z', at431pm: '2026-12-10T05:31:00Z', at9pm: '2026-12-10T10:00:00Z' },
    { season: 'winter, Thu 9 Jul 2026', open: '2026-07-09T00:00:00Z', bell: '2026-07-09T06:00:00Z', midday: '2026-07-09T03:55:00Z', auction: '2026-07-09T06:10:00Z', at2pm: '2026-07-09T04:00:00Z', at411pm: '2026-07-09T06:11:00Z', at429pm: '2026-07-09T06:29:00Z', at431pm: '2026-07-09T06:31:00Z', at9pm: '2026-07-09T11:00:00Z' },
  ];

  it.each(SEASONS)('is open at 2pm and finished once the closing auction has settled ($season)', (s) => {
    const trading = bar(s.midday, s.open, s.bell, 'Australia/Sydney');
    const closed = bar(s.auction, s.open, s.bell, 'Australia/Sydney');
    expect(lastBarIsFinal(trading, Date.parse(s.at2pm))).toBe(false);
    // The auction has only just printed: the price in hand may still be the one from before it.
    expect(lastBarIsFinal(closed, Date.parse(s.at411pm))).toBe(false);
    expect(lastBarIsFinal(closed, Date.parse(s.at429pm))).toBe(false);
    expect(lastBarIsFinal(closed, Date.parse(s.at431pm))).toBe(true);
    expect(lastBarIsFinal(closed, Date.parse(s.at9pm))).toBe(true);
  });

  // CSL on Thu 24 Dec 2026 as Yahoo sent it (market/__tests__/day-bars.test.ts): a half day, its bar stamped 2:16pm Sydney
  // with the last trade, and the session's end still given as 4:12pm.
  it('takes the end of the session from the source, half an hour on, as a saved reply gives it', () => {
    const csl = { time: [1_798_082_182], period: { start: 1_798_066_800, end: 1_798_089_120 }, zone: 'Australia/Sydney' };
    expect(lastBarIsFinal(csl, Date.parse('2026-12-24T05:41:00Z'))).toBe(false); // 4:41pm
    expect(lastBarIsFinal(csl, Date.parse('2026-12-24T05:42:00Z'))).toBe(true); // 4:42pm
  });

  it("does not take yesterday's close for today's open session", () => {
    // Thursday's bar, stamped at its close, while Friday 11 December trades: the two share a New York day.
    expect(lastBarIsFinal(bar('2026-12-10T05:10:00Z', '2026-12-10T23:00:00Z', '2026-12-11T05:00:00Z', 'Australia/Sydney'), Date.parse('2026-12-11T00:00:00Z'))).toBe(true);
  });

  it('knows by evening that a finished day came without its close', () => {
    const [s] = SEASONS;
    const unread = { period: { start: at(s.open), end: at(s.bell) }, unreadStamp: at(s.auction), zone: 'Australia/Sydney' };
    expect(sessionBehind(unread, Date.parse(s.at2pm))).toBe(false);
    expect(sessionBehind(unread, Date.parse(s.at9pm))).toBe(true);
  });
});

describe('a US session is judged as before', () => {
  // The bar is stamped with the closing trade, and the day settles ten minutes after its own close.
  it.each([
    { name: 'winter time', zone: 'America/New_York', start: '2026-12-10T14:30:00Z', end: '2026-12-10T21:00:00Z', before: '2026-12-10T21:09:00Z', after: '2026-12-10T21:10:00Z' },
    { name: 'summer time', zone: 'America/New_York', start: '2026-07-09T13:30:00Z', end: '2026-07-09T20:00:00Z', before: '2026-07-09T20:09:00Z', after: '2026-07-09T20:10:00Z' },
    { name: 'an early close at 1pm', zone: 'America/New_York', start: '2026-11-27T14:30:00Z', end: '2026-11-27T18:00:00Z', before: '2026-11-27T18:09:00Z', after: '2026-11-27T18:10:00Z' },
    { name: 'no zone named', zone: null, start: '2026-12-10T14:30:00Z', end: '2026-12-10T21:00:00Z', before: '2026-12-10T21:09:00Z', after: '2026-12-10T21:10:00Z' },
  ])('$name', ({ zone, start, end, before, after }) => {
    const closed = bar(end, start, end, zone);
    expect(lastBarIsFinal(closed, Date.parse(before))).toBe(false);
    expect(lastBarIsFinal(closed, Date.parse(after))).toBe(true);
  });

  it('a bar from the day before is finished while the next session trades', () => {
    expect(lastBarIsFinal(bar('2026-12-09T14:30:00Z', '2026-12-10T14:30:00Z', '2026-12-10T21:00:00Z', 'America/New_York'), Date.parse('2026-12-10T15:00:00Z'))).toBe(true);
  });
});
