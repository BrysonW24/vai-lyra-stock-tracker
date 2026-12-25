import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { PriceAsOf } from '@/components/tickers/PriceAsOf';
import { barPriceAsOf, closeDayOf, lastCloseWords, priceSources, priceAsOf, sharedCloseDay, watchPriceAsOf } from '@/lib/price-as-of';

// Thursday 10 Dec 2026, 15:45 in New York (20:45Z).
const NOW = new Date('2026-12-10T20:45:00Z');

describe('priceAsOf (row 517)', () => {
  it('reads a price from the open session as a time in the exchange zone', () => {
    expect(priceAsOf('2026-12-10T20:42:00Z', 'NVDA', NOW)).toEqual({ label: '15:42 New York', stale: false });
  });

  it('reads a finished day as its close, in the exchange zone, and is not stale a day later', () => {
    expect(priceAsOf('2026-12-09T21:00:00Z', 'NVDA', NOW)).toEqual({ label: 'close, Wed 9 Dec', stale: false });
  });

  it('is stale after more than one trading day, counting a weekend as no days', () => {
    expect(priceAsOf('2026-12-07T21:00:00Z', 'NVDA', NOW)?.stale).toBe(true);
    // Friday close seen on Monday morning is one trading day: not stale.
    expect(priceAsOf('2026-12-04T21:00:00Z', 'NVDA', new Date('2026-12-07T14:00:00Z'))?.stale).toBe(false);
  });

  it('uses Sydney for .AX names and says nothing without a readable stamp', () => {
    expect(priceAsOf('2026-12-10T05:10:00Z', 'CBA.AX', new Date('2026-12-10T05:30:00Z'))?.label).toBe('16:10 Sydney');
    expect(priceAsOf(null, 'NVDA', NOW)).toBeNull();
    expect(priceAsOf('not a date', 'NVDA', NOW)).toBeNull();
  });
});

describe('barPriceAsOf: a price read on a weekend', () => {
  // Read on Sunday 20 Dec 2026 at 06:24 in New York (11:24Z); the last session was Friday 18 Dec.
  const SUNDAY = new Date('2026-12-20T11:24:00Z');
  const read = '2026-12-20T11:24:00Z';

  it('names the close of the bar day, never the day the prices were read', () => {
    expect(priceAsOf(read, 'NVDA', SUNDAY)?.label).toBe('close, Sun 20 Dec');
    expect(barPriceAsOf({ stamp: read, symbol: 'NVDA', priceDay: '2026-12-18', priceFinal: true }, SUNDAY)).toEqual({ label: 'close, Fri 18 Dec', stale: false });
    expect(barPriceAsOf({ stamp: read, symbol: 'NVDA', priceDay: '2026-12-18' }, SUNDAY)?.label).toBe('close, Fri 18 Dec');
  });

  it('is stale when the bar is more than a trading day old', () => {
    expect(barPriceAsOf({ stamp: read, symbol: 'NVDA', priceDay: '2026-12-16', priceFinal: true }, SUNDAY)?.stale).toBe(true);
  });

  it('keeps the read time while the session is open, and reads the stamp when the bar day is unknown', () => {
    expect(barPriceAsOf({ stamp: '2026-12-10T20:42:00Z', symbol: 'NVDA', priceDay: '2026-12-10', priceFinal: false }, NOW)).toEqual({ label: '15:42 New York', stale: false });
    expect(barPriceAsOf({ stamp: '2026-12-09T21:00:00Z', symbol: 'NVDA' }, NOW)).toEqual(priceAsOf('2026-12-09T21:00:00Z', 'NVDA', NOW));
    expect(barPriceAsOf({ stamp: null, symbol: 'NVDA' }, NOW)).toBeNull();
  });
});

describe('watchPriceAsOf (row 643)', () => {
  it('shows the same US quote instant on both reader clocks with the New York session context', () => {
    expect(watchPriceAsOf('2026-12-10T20:42:00Z', 'NVDA', 'Australia/Sydney', NOW)?.label)
      .toBe('Fri 11 Dec 07:42 Sydney (15:42 New York market time)');
    expect(watchPriceAsOf('2026-12-10T20:42:00Z', 'NVDA', 'America/New_York', NOW)?.label)
      .toBe('Thu 10 Dec 15:42 New York');
  });
  it('keeps the ASX close session and source instead of calling the bar stamp a live read', () => {
    const html = renderToStaticMarkup(<PriceAsOf stamp="2026-12-10T05:10:00Z" symbol="CBA.AX" sessionDate="2026-12-10" source="Yahoo" readerZone="America/New_York" now={NOW} />);
    expect(html).toContain('ASX close');
    expect(html).toContain('Yahoo');
    expect(html).not.toContain('New York market time');
  });
});

describe('PriceAsOf', () => {
  it('uses the price bar day when the source was read on the following day', () => {
    const html = renderToStaticMarkup(<PriceAsOf stamp="2026-12-11T20:45:00Z" symbol="NVDA" priceDay="2026-12-10" priceFinal now={new Date('2026-12-11T20:46:00Z')} />);
    expect(html).toContain('as of close, Thu 10 Dec');
    expect(html).not.toContain('Fri 11 Dec');
  });
  it('shows "as of close, Wed 9 Dec" and flags a stale figure', () => {
    expect(renderToStaticMarkup(<PriceAsOf stamp="2026-12-09T21:00:00Z" symbol="NVDA" now={NOW} />)).toContain('as of close, Wed 9 Dec');
    const stale = renderToStaticMarkup(<PriceAsOf stamp="2026-12-03T21:00:00Z" symbol="NVDA" now={NOW} />);
    expect(stale).toContain('- stale');
  });
  it('renders nothing without a stamp', () => {
    expect(renderToStaticMarkup(<PriceAsOf stamp={null} symbol="NVDA" now={NOW} />)).toBe('');
  });
});

/** The one line under a list (watchlist.html, portfolio.html): which close every price is from. */
describe('the close a list of prices shares', () => {
  it('reads a finished day, a daily bar or an ASX session as its close day', () => {
    expect(closeDayOf({ stamp: '2026-12-09T21:00:00Z', symbol: 'NVDA' }, NOW)).toBe('Wed 9 Dec');
    expect(closeDayOf({ symbol: 'NVDA', priceDay: '2026-12-09', priceFinal: true }, NOW)).toBe('Wed 9 Dec');
    // NOW is already Friday morning in Sydney, so the ASX close is Thursday's.
    expect(closeDayOf({ stamp: '2026-12-10T06:10:00Z', symbol: 'CBA.AX', sessionDate: '2026-12-10' }, NOW)).toBe('Thu 10 Dec');
  });

  it('has no close day for a price from the open session, a stale price or no stamp', () => {
    expect(closeDayOf({ stamp: '2026-12-10T20:42:00Z', symbol: 'NVDA' }, NOW)).toBeNull();
    expect(closeDayOf({ symbol: 'NVDA', priceDay: '2026-12-10', priceFinal: false }, NOW)).toBeNull();
    expect(closeDayOf({ stamp: '2026-12-07T21:00:00Z', symbol: 'NVDA' }, NOW)).toBeNull();
    expect(closeDayOf({ stamp: null, symbol: 'NVDA' }, NOW)).toBeNull();
  });

  it('names the day only when every price shares it', () => {
    const wed = { stamp: '2026-12-09T21:00:00Z', symbol: 'NVDA' };
    expect(sharedCloseDay([wed, { stamp: '2026-12-09T21:00:00Z', symbol: 'AMD' }], NOW)).toBe('Wed 9 Dec');
    expect(sharedCloseDay([wed, { stamp: '2026-12-08T21:00:00Z', symbol: 'AMD' }], NOW)).toBeNull();
    expect(sharedCloseDay([wed, { stamp: '2026-12-10T20:42:00Z', symbol: 'AMD' }], NOW)).toBeNull();
    expect(sharedCloseDay([], NOW)).toBeNull();
    expect(lastCloseWords('Wed 9 Dec')).toBe('Prices at the last close, Wed 9 Dec');
    expect(lastCloseWords('Wed 9 Dec', priceSources([{}, {}]))).toBe('Prices at the last close, Wed 9 Dec, Yahoo Finance');
    // An Australian close can come from another source, so it is named and never passed off as Yahoo's.
    expect(priceSources([{ priceSource: 'EODHD' }, {}, { priceSource: 'EODHD' }])).toBe('Yahoo Finance and EODHD');
    expect(priceSources([{ priceSource: 'EODHD' }])).toBe('EODHD');
  });
});
