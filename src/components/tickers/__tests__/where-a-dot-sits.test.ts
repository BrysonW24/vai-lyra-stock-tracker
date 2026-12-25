/**
 * Where a dated item sits on a stock's price line (ticker-v3.html, "Where a dot sits"; ruled by Lyra-comms on
 * 24 Dec 2026). Every time below is an absolute instant with its zone, and the function reads no clock, so
 * these hold whatever day or zone they run in.
 *
 * New York closes at 4pm: 21:00 UTC in December, 20:00 UTC in July. Thursday 24 Dec 2026 is a short day (1pm,
 * 18:00 UTC) and Friday 25 Dec is shut.
 */
import { describe, expect, it } from 'vitest';
import { whereADotSits, type ChartSessions } from '@/components/tickers/where-a-dot-sits';

/** Monday 7 Dec to Tuesday 15 Dec 2026, every session finished. */
const WEEK: ChartSessions = { dates: ['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-14', '2026-12-15'], lastDayFinished: true };
const published = (at: string, sessions: ChartSessions = WEEK, symbol = 'NWR') => whereADotSits({ kind: 'published', at }, sessions, symbol);
const event = (day: string, sessions: ChartSessions = WEEK, symbol = 'NWR') => whereADotSits({ kind: 'event', day }, sessions, symbol);
const on = (session: string) => ({ placed: true, session });
const none = (why: string) => ({ placed: false, why });

describe('a published item sits on the first session whose close came after it', () => {
  it('published while the market is open: that day', () => {
    expect(published('2026-12-10T15:30:00Z')).toEqual(on('2026-12-10')); // 10:30am New York, Thursday
  });

  it('published before the open: that day, since its close is still to come', () => {
    expect(published('2026-12-10T12:00:00Z')).toEqual(on('2026-12-10')); // 7am New York
  });

  it('published after the close: the next session', () => {
    expect(published('2026-12-10T21:05:00Z')).toEqual(on('2026-12-11')); // 4:05pm New York, Thursday
  });

  it('published at the very moment of the close: the next session, because that close did not come after it', () => {
    expect(published('2026-12-10T21:00:00Z')).toEqual(on('2026-12-11'));
    expect(published('2026-12-10T20:59:59Z')).toEqual(on('2026-12-10'));
  });

  it('published on a Friday evening or over the weekend: Monday', () => {
    expect(published('2026-12-11T22:30:00Z')).toEqual(on('2026-12-14'));
    expect(published('2026-12-12T03:00:00Z')).toEqual(on('2026-12-14')); // Saturday in Sydney, Friday night in New York
    expect(published('2026-12-13T15:00:00Z')).toEqual(on('2026-12-14')); // Sunday
  });

  it('reads the instant, not the day written: a Sydney morning stamp is the New York evening before', () => {
    // 8:05am Friday in Sydney is 4:05pm Thursday in New York, after Thursday's close.
    expect(published('2026-12-11T08:05:00+11:00')).toEqual(on('2026-12-11'));
    // 6am Friday in Sydney is 2pm Thursday in New York, before it.
    expect(published('2026-12-11T06:00:00+11:00')).toEqual(on('2026-12-10'));
  });

  it('keeps the 4pm close through daylight time, when it is 20:00 UTC', () => {
    const july: ChartSessions = { dates: ['2026-07-13', '2026-07-14', '2026-07-15'] };
    expect(published('2026-07-14T19:59:00Z', july)).toEqual(on('2026-07-14'));
    expect(published('2026-07-14T20:01:00Z', july)).toEqual(on('2026-07-15'));
  });

  it('knows a short day closes at 1pm, and skips the day the market is shut', () => {
    const christmas: ChartSessions = { dates: ['2026-12-22', '2026-12-23', '2026-12-24', '2026-12-28'] };
    expect(published('2026-12-24T17:30:00Z', christmas)).toEqual(on('2026-12-24')); // 12:30pm, before the 1pm close
    expect(published('2026-12-24T19:00:00Z', christmas)).toEqual(on('2026-12-28')); // 2pm, after it
    expect(published('2026-12-25T15:00:00Z', christmas)).toEqual(on('2026-12-28')); // Christmas Day
  });
});

describe('an item with a date and no time is not placed by guess', () => {
  it('a day alone has no dot, however it is handed over', () => {
    expect(whereADotSits({ kind: 'published', day: '2026-12-10' }, WEEK, 'NWR')).toEqual(none('no-time'));
    expect(published('2026-12-10')).toEqual(none('no-time'));
  });

  it('a time with no zone has no dot either: the instant is not known', () => {
    expect(published('2026-12-10T16:30:00')).toEqual(none('no-time'));
    expect(published('2026-12-10T16:30')).toEqual(none('no-time'));
  });

  it('words that are not a date are said to be unreadable, never placed', () => {
    expect(published('yesterday')).toEqual(none('unreadable'));
    expect(published('')).toEqual(none('unreadable'));
    expect(whereADotSits({ kind: 'published', day: '10 Dec' }, WEEK, 'NWR')).toEqual(none('unreadable'));
    expect(event('10 Dec 2026')).toEqual(none('unreadable'));
    expect(event('2026-13-40')).toEqual(none('unreadable'));
  });
});

describe('a date the calendar does not have is unreadable, never rolled over to the next month', () => {
  // lyra-reader-1, 24 Dec: 30 February was read as 2 March.
  it('a published item, an event and a day alone', () => {
    const march: ChartSessions = { dates: ['2026-02-27', '2026-03-02', '2026-03-03'] };
    expect(published('2026-02-30T15:30:00Z', march)).toEqual(none('unreadable'));
    expect(event('2026-02-30', march)).toEqual(none('unreadable'));
    expect(event('2026-13-01', march)).toEqual(none('unreadable'));
    expect(whereADotSits({ kind: 'published', day: '2026-02-30' }, march, 'NWR')).toEqual(none('unreadable'));
  });

  it('a real last day of February is still read', () => {
    const leap: ChartSessions = { dates: ['2028-02-28', '2028-02-29', '2028-03-01'] };
    expect(event('2028-02-29', leap)).toEqual(on('2028-02-29'));
    expect(published('2028-02-29T15:30:00Z', leap)).toEqual(on('2028-02-29'));
  });
});

describe('an event with its own date sits on that date', () => {
  it('an insider trade or an award dated on a session sits on that session', () => {
    expect(event('2026-12-10')).toEqual(on('2026-12-10'));
    expect(event('2026-12-07')).toEqual(on('2026-12-07'));
    expect(event('2026-12-15')).toEqual(on('2026-12-15'));
  });

  it('is never moved to a neighbouring session: a date the market was shut has no dot', () => {
    expect(event('2026-12-12')).toEqual(none('not-a-session')); // a Saturday
    expect(event('2026-12-13')).toEqual(none('not-a-session'));
  });

  it('older than the chart, or later than its last close, has no dot', () => {
    expect(event('2026-12-04')).toEqual(none('before-chart'));
    expect(event('2026-12-16')).toEqual(none('not-yet'));
  });

  it('works for an ASX name, whose sessions are its own', () => {
    const asx: ChartSessions = { dates: ['2026-12-09', '2026-12-10', '2026-12-11'] };
    expect(event('2026-12-10', asx, 'HGD.AX')).toEqual(on('2026-12-10'));
  });
});

describe('a session with no close yet holds no dot', () => {
  const open: ChartSessions = { ...WEEK, lastDayFinished: false }; // Tuesday 15 Dec is still trading

  it('an item published during the session that is still trading waits for its close', () => {
    expect(published('2026-12-15T15:30:00Z', open)).toEqual(none('not-yet'));
    expect(published('2026-12-14T21:30:00Z', open)).toEqual(none('not-yet')); // Monday evening: its session is Tuesday
  });

  it('an event dated on the session that is still trading waits too', () => {
    expect(event('2026-12-15', open)).toEqual(none('not-yet'));
    expect(event('2026-12-14', open)).toEqual(on('2026-12-14'));
  });

  it('an item published after the last close on the chart waits for the next session', () => {
    expect(published('2026-12-15T21:30:00Z')).toEqual(none('not-yet'));
  });

  it('a chart with no sessions places nothing', () => {
    expect(published('2026-12-10T15:30:00Z', { dates: [] })).toEqual(none('not-yet'));
    expect(event('2026-12-10', { dates: [] })).toEqual(none('not-yet'));
  });
});

describe('an item older than the chart is not pinned to its first session', () => {
  const fromMonday: ChartSessions = { dates: ['2026-12-14', '2026-12-15'] };

  it('published after the session before the chart had closed: the first session is right', () => {
    expect(published('2026-12-12T15:00:00Z', fromMonday)).toEqual(on('2026-12-14')); // Saturday
    expect(published('2026-12-11T21:00:00Z', fromMonday)).toEqual(on('2026-12-14')); // Friday, at its close
  });

  it('published before that close: it belongs to a session the chart does not hold', () => {
    expect(published('2026-12-11T20:00:00Z', fromMonday)).toEqual(none('before-chart')); // Friday 3pm New York
    expect(published('2026-12-01T15:00:00Z', fromMonday)).toEqual(none('before-chart'));
  });
});

/**
 * Production does return such charts: the source drops a day whose close is blank, and Tuesday 22 Dec 2026 was
 * missing for every name (lyra-reader-1, 24 Dec). The market traded that Tuesday.
 */
describe('a trading day missing from the chart does not move an item to the next day the chart holds', () => {
  const noTuesday: ChartSessions = { dates: ['2026-12-18', '2026-12-21', '2026-12-23'], lastDayFinished: true };

  it('published during the missing session: its close is missing, so it has no dot', () => {
    expect(published('2026-12-22T15:30:00Z', noTuesday)).toEqual(none('no-close')); // Tuesday 10:30am New York
    expect(published('2026-12-21T22:00:00Z', noTuesday)).toEqual(none('no-close')); // Monday 5pm: Tuesday's close came next
  });

  it('published after the missing session had closed: the next session is right', () => {
    expect(published('2026-12-22T21:00:00Z', noTuesday)).toEqual(on('2026-12-23')); // Tuesday, at its close
    expect(published('2026-12-22T22:00:00Z', noTuesday)).toEqual(on('2026-12-23')); // Tuesday 5pm
  });

  it('the sessions on either side of the gap are placed as ever', () => {
    expect(published('2026-12-21T15:30:00Z', noTuesday)).toEqual(on('2026-12-21')); // Monday 10:30am
    expect(published('2026-12-18T22:00:00Z', noTuesday)).toEqual(on('2026-12-21')); // Friday 5pm: over the weekend
  });

  it('two days missing in a row: an item from the first of them has no dot either', () => {
    const noMondayOrTuesday: ChartSessions = { dates: ['2026-12-18', '2026-12-23'] };
    expect(published('2026-12-21T15:30:00Z', noMondayOrTuesday)).toEqual(none('no-close'));
  });

  it('an event dated the missing day is not said to fall on a day the market was shut', () => {
    expect(event('2026-12-22', noTuesday)).toEqual(none('no-close'));
    expect(event('2026-12-19', noTuesday)).toEqual(none('not-a-session')); // a Saturday
  });

  it('a listed holiday inside the chart is still a day the market was shut', () => {
    const overChristmas: ChartSessions = { dates: ['2026-12-24', '2026-12-28'] };
    expect(event('2026-12-25', overChristmas)).toEqual(none('not-a-session'));
    expect(published('2026-12-24T22:00:00Z', overChristmas)).toEqual(on('2026-12-28')); // after the 1pm close: Monday
  });

  it('tells the two apart for an ASX name by the ASX list', () => {
    expect(event('2026-12-10', { dates: ['2026-12-09', '2026-12-11'] }, 'HGD.AX')).toEqual(none('no-close'));
    // Monday 28 Dec 2026 is a holiday in Sydney and a session in New York.
    const overBoxingDay: ChartSessions = { dates: ['2026-12-24', '2026-12-29'] };
    expect(event('2026-12-28', overBoxingDay, 'HGD.AX')).toEqual(none('not-a-session'));
    expect(event('2026-12-28', overBoxingDay)).toEqual(none('no-close'));
  });
});

describe('a closing time that is not known is never assumed', () => {
  it('outside the years the calendar lists, an afternoon item on its own day is not placed: the day may have been short', () => {
    // Wednesday 24 Dec 2025 closed at 1pm, and the calendar starts in 2026.
    const lastYear: ChartSessions = { dates: ['2025-12-24', '2025-12-26', '2025-12-29'] };
    expect(published('2025-12-24T19:00:00Z', lastYear)).toEqual(none('close-unknown')); // 2pm New York
    expect(published('2025-12-24T16:00:00Z', lastYear)).toEqual(on('2025-12-24')); // 11am: before any close
  });

  it('outside those years a weekday the chart skips may have been a holiday or a missing close: not known, so not placed', () => {
    // Thursday 25 Dec 2025 was Christmas Day. The calendar starts in 2026 and cannot say so.
    const lastYear: ChartSessions = { dates: ['2025-12-24', '2025-12-26', '2025-12-29'] };
    expect(published('2025-12-24T22:00:00Z', lastYear)).toEqual(none('close-unknown')); // Wednesday 5pm New York
    expect(published('2025-12-25T23:00:00Z', lastYear)).toEqual(on('2025-12-26')); // Thursday 6pm: after any close that day had
    expect(published('2025-12-27T15:00:00Z', lastYear)).toEqual(on('2025-12-29')); // Saturday: a weekend is known in any year
    expect(event('2025-12-25', lastYear)).toEqual(none('close-unknown'));
    expect(event('2025-12-27', lastYear)).toEqual(none('not-a-session'));
    // The same doubt at the chart's first day: it starts on Friday 26 Dec.
    expect(published('2025-12-24T22:00:00Z', { dates: ['2025-12-26', '2025-12-29'] })).toEqual(none('close-unknown'));
  });

  it('a published item on an ASX name is not placed: Lyra holds no ASX closing times', () => {
    const asx: ChartSessions = { dates: ['2026-12-09', '2026-12-10', '2026-12-11'] };
    expect(published('2026-12-10T02:00:00Z', asx, 'HGD.AX')).toEqual(none('close-unknown'));
  });
});

describe('no dot says the price moved because of the item', () => {
  it('the answer is a session day or a reason, and holds no price, move or cause', () => {
    expect(Object.keys(published('2026-12-10T15:30:00Z')).sort()).toEqual(['placed', 'session']);
    expect(Object.keys(event('2026-12-12')).sort()).toEqual(['placed', 'why']);
  });
});
