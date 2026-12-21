/**
 * The "stale" price rule counted weekdays and ignored market holidays, so on Monday 28 Dec, with the US shut on Friday
 * 25 Dec, every US price on the ticker page and /plan would have read stale (and the same after 1 Jan). It now counts
 * trading days by the exchange's own calendar (NYSE and ASX), with "today" read in the exchange's zone.
 */
import { describe, expect, it } from 'vitest';
import { latestClosedSession, readMayBeStale } from '@/lib/updates/view';
import { ASX_MARKET_CALENDAR_END, ASX_MARKET_HOLIDAYS, US_MARKET_HOLIDAYS, exchangeOf, isTradingDayOn, tradingDaysBetween } from '@/lib/market-calendar';
import { priceAsOf } from '@/lib/price-as-of';

const stale = (stamp: string, symbol: string, now: string) => priceAsOf(stamp, symbol, new Date(now))?.stale;

describe('the US after Christmas and New Year', () => {
  // Thursday 24 Dec closes early at 13:00 New York (18:00Z); Friday 25 Dec is shut.
  const CHRISTMAS_EVE_CLOSE = '2026-12-24T18:00:00Z';

  it('does not call the Thursday close stale on Monday 28 Dec, the next session after Christmas', () => {
    expect(tradingDaysBetween('2026-12-24', '2026-12-28', 'US')).toBe(1);
    expect(stale(CHRISTMAS_EVE_CLOSE, 'NVDA', '2026-12-28T14:00:00Z')).toBe(false);
    // Over the weekend itself nothing has traded since.
    expect(stale(CHRISTMAS_EVE_CLOSE, 'NVDA', '2026-12-26T15:00:00Z')).toBe(false);
  });

  it('calls it stale once a session has really been missed: Tuesday 29 Dec', () => {
    expect(stale(CHRISTMAS_EVE_CLOSE, 'NVDA', '2026-12-29T14:00:00Z')).toBe(true);
  });

  it('does not call the 31 Dec close stale on Monday 4 Jan, after New Year\'s Day', () => {
    expect(tradingDaysBetween('2026-12-31', '2027-01-04', 'US')).toBe(1);
    expect(stale('2026-12-31T21:00:00Z', 'NVDA', '2027-01-04T14:00:00Z')).toBe(false);
    expect(stale('2026-12-31T21:00:00Z', 'NVDA', '2027-01-05T14:00:00Z')).toBe(true);
  });

  it('reads today in New York, not UTC: Monday evening in New York is already Tuesday in UTC', () => {
    // 02:00Z on 29 Dec is 21:00 on Monday 28 Dec in New York.
    expect(stale(CHRISTMAS_EVE_CLOSE, 'NVDA', '2026-12-29T02:00:00Z')).toBe(false);
  });
});

describe('the ASX after Christmas and New Year', () => {
  // The ASX closes early at 14:10 Sydney (03:10Z) on Thursday 24 Dec; Fri 25 Dec and Mon 28 Dec (Boxing Day substitute) are shut.
  const ASX_EVE_CLOSE = '2026-12-24T03:10:00Z';

  it('is not stale on Monday 28 or Tuesday 29 Dec, and is on Wednesday 30', () => {
    expect(stale(ASX_EVE_CLOSE, 'CBA.AX', '2026-12-28T02:00:00Z')).toBe(false);
    expect(stale(ASX_EVE_CLOSE, 'CBA.AX', '2026-12-29T02:00:00Z')).toBe(false);
    expect(stale(ASX_EVE_CLOSE, 'CBA.AX', '2026-12-30T02:00:00Z')).toBe(true);
  });

  it('reads today in Sydney: early Monday 28 Dec Sydney is still Sunday in UTC', () => {
    // 20:00Z on Sunday 27 Dec is 07:00 on Monday 28 Dec in Sydney.
    expect(tradingDaysBetween('2026-12-24', '2026-12-28', 'ASX')).toBe(0);
    expect(stale(ASX_EVE_CLOSE, 'CBA.AX', '2026-12-27T20:00:00Z')).toBe(false);
  });

  it('is not stale on Monday 4 Jan after New Year\'s Day', () => {
    expect(stale('2026-12-31T03:10:00Z', 'CBA.AX', '2027-01-04T02:00:00Z')).toBe(false);
    expect(stale('2026-12-31T03:10:00Z', 'CBA.AX', '2027-01-05T02:00:00Z')).toBe(true);
  });
});

describe('the calendar', () => {
  it('shuts the ASX on the days its own calendar closes, and keeps early closes and the 2027 ANZAC substitute open', () => {
    for (const day of ['2026-12-25', '2026-12-28', '2027-01-01', '2027-12-27', '2027-12-28', '2026-04-06', '2026-06-08']) {
      expect(isTradingDayOn(day, 'ASX'), day).toBe(false);
    }
    for (const day of ['2026-12-24', '2026-12-31', '2027-04-26', '2027-12-24']) expect(isTradingDayOn(day, 'ASX'), day).toBe(true);
    expect(ASX_MARKET_HOLIDAYS.has('2026-12-25')).toBe(true);
  });

  it('shuts the US on the NYSE\'s Christmas and New Year closes, not on the ASX\'s Boxing Day', () => {
    expect(US_MARKET_HOLIDAYS.has('2026-12-25')).toBe(true);
    expect(US_MARKET_HOLIDAYS.has('2027-01-01')).toBe(true);
    expect(isTradingDayOn('2026-12-28', 'US')).toBe(true);
    // The ASX trades on the US's Thanksgiving; the US does not.
    expect(isTradingDayOn('2026-11-26', 'ASX')).toBe(true);
    expect(isTradingDayOn('2026-11-26', 'US')).toBe(false);
  });

  it('reads .AX as the ASX and everything else as US, and skips only weekends past a list\'s end', () => {
    expect(exchangeOf('cba.ax')).toBe('ASX');
    expect(exchangeOf('NVDA')).toBe('US');
    // 25 Dec 2028 is a Monday the NYSE list covers; 2029 is past every list, so a Monday is simply a day.
    expect(isTradingDayOn('2028-12-25', 'US')).toBe(false);
    expect(isTradingDayOn('2029-01-01', 'US')).toBe(true);
    expect(isTradingDayOn('2028-12-25', 'ASX')).toBe(true);
  });
});

describe('the Updates page after a US holiday', () => {
  it('names Thursday 24 Dec as the latest closed session from Fri 25 Dec 4pm New York (Sat 26 Dec 8am Sydney), so no "newer session" note', () => {
    const afterChristmasClose = new Date('2026-12-25T21:00:00Z'); // 16:00 New York on the holiday
    expect(latestClosedSession(afterChristmasClose)).toBe('2026-12-24');
    expect(readMayBeStale('2026-12-24', new Date('2026-12-25T21:30:00Z'))).toBe(false);
    expect(latestClosedSession(new Date('2026-12-26T21:00:00Z'))).toBe('2026-12-24');
    // Monday 28 Dec before the bell is still Thursday's; after the bell it is Monday's.
    expect(latestClosedSession(new Date('2026-12-28T20:00:00Z'))).toBe('2026-12-24');
    expect(latestClosedSession(new Date('2026-12-28T21:30:00Z'))).toBe('2026-12-28');
  });

  it('does the same over New Year: 31 Dec stays the latest closed session until Mon 4 Jan closes', () => {
    expect(latestClosedSession(new Date('2027-01-01T22:00:00Z'))).toBe('2026-12-31');
    expect(readMayBeStale('2026-12-31', new Date('2027-01-03T15:00:00Z'))).toBe(false);
    expect(latestClosedSession(new Date('2027-01-04T21:30:00Z'))).toBe('2027-01-04');
    expect(readMayBeStale('2026-12-31', new Date('2027-01-04T21:30:00Z'))).toBe(true);
  });
});

describe('the ASX list has an end, and goes red 90 days before it', () => {
  it('goes red only inside the last 90 days of the list, so someone has to extend it', () => {
    const end = Date.parse(`${ASX_MARKET_CALENDAR_END}T00:00:00Z`);
    expect(Date.now(), 'extend ASX_MARKET_HOLIDAYS in market-calendar.ts from the ASX trading calendar (asx.com.au), then ASX_MARKET_CALENDAR_END').toBeLessThan(end - 90 * 86_400_000);
  });
});
