import { describe, expect, it } from 'vitest';
import { lastFinishedSession, listingOf, priceAsOf, quoteWhen, quoteWhenWords, quotedPriceLine } from '@/lib/price-as-of';

/**
 * A looked-up price is "now" only from the session open now. Live fault, 21 Dec: Watchlist said
 * "NVDA is $127.53 now" on a Monday in Sydney for a price days old. All instants are absolute UTC.
 */
describe('when a looked-up price is from', () => {
  // Friday 18 Dec 2026: New York is UTC-5, so the session runs 14:30 to 21:00 UTC.
  const midSession = '2026-12-18T16:00:00Z';
  const fridayClose = '2026-12-18T21:00:00Z';

  it('is "now" for a price a few minutes old in the open session', () => {
    expect(quoteWhen({ symbol: 'NVDA', asOf: midSession }, new Date('2026-12-18T16:05:00Z'))).toEqual({ live: true });
  });

  it('names the time for an older price in a session still open', () => {
    expect(quoteWhen({ symbol: 'NVDA', asOf: midSession }, new Date('2026-12-18T18:00:00Z'))).toEqual({ live: false, at: '11:00 New York' });
  });

  it('is the weekday close once the session has shut, the same evening and over the weekend', () => {
    expect(quoteWhen({ symbol: 'NVDA', asOf: fridayClose }, new Date('2026-12-18T23:00:00Z'))).toEqual({ live: false, at: "Friday's close" });
    // Monday 21 Dec, 1:50pm Sydney: still Sunday evening in New York.
    expect(quoteWhen({ symbol: 'NVDA', asOf: fridayClose }, new Date('2026-12-21T02:50:00Z'))).toEqual({ live: false, at: "Friday's close" });
  });

  it('gives the full day for a price more than a trading day old', () => {
    expect(quoteWhen({ symbol: 'AMD', asOf: '2026-12-11T21:00:00Z' }, new Date('2026-12-21T02:50:00Z'))).toEqual({ live: false, at: 'the close on Fri 11 Dec' });
  });

  it('uses the exchange day of a closing price that has no instant', () => {
    expect(quoteWhen({ symbol: 'BHP.AX', sessionDate: '2026-12-18' }, new Date('2026-12-21T02:50:00Z'))).toEqual({ live: false, at: 'the close on Fri 18 Dec' });
  });

  it('is never "now" with no date at all, or with a stamp from the future', () => {
    expect(quoteWhen({ symbol: 'NVDA' }, new Date('2026-12-18T16:05:00Z')).live).toBe(false);
    expect(quoteWhen({ symbol: 'NVDA', asOf: '2026-12-18T17:00:00Z' }, new Date('2026-12-18T16:05:00Z')).live).toBe(false);
  });

  it('writes one sentence for either case', () => {
    expect(quotedPriceLine('NVDA', '$127.53', { live: true })).toBe('NVDA is $127.53 now.');
    expect(quotedPriceLine('NVDA', '$141.22', { live: false, at: "Friday's close" })).toBe("NVDA was $141.22 at Friday's close.");
  });
});

describe('a listing outside New York and Sydney', () => {
  // Friday 18 Dec 2026, 16:35 in London is 11:35 in New York, mid-session on the wrong clock.
  const londonClose = '2026-12-18T16:35:00Z';

  it('is placed by its suffix, and a share class is still a US listing', () => {
    expect(listingOf('VOD.L')).toEqual({ zone: 'Europe/London', place: 'London', sessions: null });
    expect(listingOf('SHOP.TO').place).toBe('Toronto');
    expect(listingOf('BHP.AX')).toEqual({ zone: 'Australia/Sydney', place: 'Sydney', sessions: 'ASX' });
    expect(listingOf('NVDA').sessions).toBe('US');
    expect(listingOf('BRK.B').sessions).toBe('US');
    expect(listingOf('BRK-B').sessions).toBe('US');
    expect(listingOf('ABC.ZZ')).toEqual({ zone: 'UTC', place: 'UTC', sessions: null });
  });

  it('reads the time on its own clock, never New York', () => {
    expect(priceAsOf(londonClose, 'VOD.L', new Date('2026-12-18T17:00:00Z'))).toEqual({ label: '16:35 London', stale: false });
    expect(priceAsOf(londonClose, 'ABC.ZZ', new Date('2026-12-18T17:00:00Z'))?.label).toBe('16:35 UTC');
  });

  it('is never the price now, and says its own time and place', () => {
    expect(quoteWhen({ symbol: 'VOD.L', asOf: londonClose }, new Date('2026-12-18T16:36:00Z'))).toEqual({ live: false, at: '16:35 London' });
    expect(quoteWhen({ symbol: 'VOD.L', asOf: londonClose }, new Date('2026-12-21T02:50:00Z'))).toEqual({ live: false, at: 'the close on Fri 18 Dec (London)' });
  });

  it('counts weekdays for a stale price where Lyra holds no holiday list', () => {
    expect(priceAsOf(londonClose, 'VOD.L', new Date('2026-12-21T12:00:00Z'))?.stale).toBe(false);
    expect(priceAsOf(londonClose, 'VOD.L', new Date('2026-12-22T12:00:00Z'))?.stale).toBe(true);
  });
});

describe('the tail of a line that has given the price', () => {
  it('says now, or when', () => {
    expect(quoteWhenWords({ live: true })).toBe('now');
    expect(quoteWhenWords({ live: false, at: "Friday's close" })).toBe("at Friday's close");
  });
});

describe('after the exchange has shut for the day', () => {
  // Monday 21 Dec 2026. The ASX shuts at 4pm Sydney (05:00Z); its closing price comes minutes later.
  const beforeBell = '2026-12-21T04:58:00Z';

  it('a price from just before the bell is the price now while the exchange is open', () => {
    expect(quoteWhen({ symbol: 'BHP.AX', asOf: beforeBell }, new Date('2026-12-21T04:59:00Z'))).toEqual({ live: true });
  });

  it('is not now at 4:22pm, and is not called the close either: it says its own time', () => {
    expect(quoteWhen({ symbol: 'BHP.AX', asOf: beforeBell }, new Date('2026-12-21T05:22:00Z'))).toEqual({ live: false, at: '15:58 Sydney' });
    expect(quotedPriceLine('BHP.AX', 'A$57.87', quoteWhen({ symbol: 'BHP.AX', asOf: beforeBell }, new Date('2026-12-21T05:22:00Z')))).toBe('BHP.AX was A$57.87 at 15:58 Sydney.');
  });

  it('the closing price, once it arrives, is the close and its day', () => {
    expect(quoteWhen({ symbol: 'BHP.AX', asOf: '2026-12-21T05:10:00Z' }, new Date('2026-12-21T05:33:00Z'))).toEqual({ live: false, at: "Monday's close" });
  });

  it('the same holds in New York', () => {
    expect(quoteWhen({ symbol: 'NVDA', asOf: '2026-12-18T20:58:00Z' }, new Date('2026-12-18T21:10:00Z'))).toEqual({ live: false, at: '15:58 New York' });
  });

  // Thursday 24 Dec 2026: New York shut at 1pm, 18:00 UTC. Live fault, 25 Dec: that close was called "13:00 New York".
  it.each([
    ['12:55pm', '2026-12-24T17:55:00Z', '12:55 New York'],
    ['1:00pm', '2026-12-24T18:00:00Z', "Thursday's close"],
    ['1:10pm', '2026-12-24T18:10:00Z', "Thursday's close"],
  ])('on a New York half day a %s price is never the price now once it has shut', (_, asOf, at) => {
    expect(quoteWhen({ symbol: 'NVDA', asOf }, new Date('2026-12-24T18:12:00Z'))).toEqual({ live: false, at });
    // 9:30am on Christmas Day in Sydney, then that evening.
    expect(quoteWhen({ symbol: 'NVDA', asOf }, new Date('2026-12-24T22:30:00Z'))).toEqual({ live: false, at });
    expect(quoteWhen({ symbol: 'NVDA', asOf }, new Date('2026-12-25T08:00:00Z'))).toEqual({ live: false, at: "Thursday's close" });
  });

  it('is still the price now before a half day shuts', () => {
    expect(quoteWhen({ symbol: 'NVDA', asOf: '2026-12-24T17:55:00Z' }, new Date('2026-12-24T17:58:00Z'))).toEqual({ live: true });
  });

  it('counts a half day as finished from 1pm, and an ordinary day from 4pm', () => {
    const finished = (now: string, symbol = 'NVDA') => lastFinishedSession(symbol, new Date(now));
    expect(finished('2026-12-24T17:59:00Z')).toBe('2026-12-23');
    expect(finished('2026-12-24T18:00:00Z')).toBe('2026-12-24');
    expect(finished('2026-12-18T20:59:00Z')).toBe('2026-12-17');
    expect(finished('2026-12-18T21:00:00Z')).toBe('2026-12-18');
    expect(finished('2026-12-24T03:00:00Z', 'BHP.AX')).toBe('2026-12-23');
  });

  it('1pm is still the middle of an ordinary day, and of any day in Sydney', () => {
    expect(quoteWhen({ symbol: 'NVDA', asOf: '2026-12-18T18:00:00Z' }, new Date('2026-12-18T18:10:00Z'))).toEqual({ live: true });
    expect(quoteWhen({ symbol: 'BHP.AX', asOf: '2026-12-24T02:00:00Z' }, new Date('2026-12-24T02:10:00Z'))).toEqual({ live: true });
  });
});
