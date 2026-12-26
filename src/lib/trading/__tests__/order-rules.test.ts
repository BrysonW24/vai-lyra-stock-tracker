/** When a waiting practice order fills. Every share, day and price is made up, and each sum is worked out by hand. */
import { describe, expect, it } from 'vitest';
import { isTradingDayOn } from '@/lib/market-calendar';
import { orderDays, workOutOrder, type DaysRead, type WaitingOrder } from '../order-rules';
import { plusDays } from '../trade-splits';

type Day = DaysRead['days'][number];
const day = (date: string, open: number, high: number, low: number): Day => ({ date, range: { open, high, low } });
/** Three in the afternoon in New York on Tuesday 8 December. The first day counted is Wednesday the 9th. */
const TUESDAY = '2026-12-08T20:00:00Z';
/** The evening in New York on a day, after its close. */
const evening = (date: string) => new Date(`${date}T23:00:00Z`);

const buyLimit = (limit: number): WaitingOrder => ({ symbol: 'AAPL', placedAt: TUESDAY, type: 'limit', side: 'buy', limit });
const sellLimit = (limit: number): WaitingOrder => ({ symbol: 'NVDA', placedAt: TUESDAY, type: 'limit', side: 'sell', limit });
const stop = (at: number): WaitingOrder => ({ symbol: 'NVDA', placedAt: TUESDAY, type: 'stop', side: 'sell', stop: at });
const stopLimit = (at: number, limit: number): WaitingOrder => ({ symbol: 'NVDA', placedAt: TUESDAY, type: 'stop_limit', side: 'sell', stop: at, limit });

/** The order worked out on the evening of the last of these days. */
const after = (order: WaitingOrder, ...days: Day[]) => workOutOrder(order, { days, lastDayFinished: true }, 1, evening(days.at(-1)!.date));
const filled = (on: string, at: 'open' | 'stop' | 'limit', dayPrice: number, price: number) => ({ state: 'filled', fill: { on, at, dayPrice, price } });

describe('the pictures in the drawing', () => {
  const beforeTheGap = [day('2026-12-09', 158, 159, 153), day('2026-12-10', 154, 155, 149), day('2026-12-11', 150, 151, 146), day('2026-12-14', 147, 148, 142)];
  const gap = day('2026-12-15', 126, 130, 124);

  it('buys AAPL at US$180.00 on the Friday its low is US$179.60', () => {
    const days = [day('2026-12-09', 191, 195, 187), day('2026-12-10', 188, 190, 184), day('2026-12-11', 185, 187, 179.6)];
    expect(after(buyLimit(180), ...days)).toMatchObject(filled('2026-12-11', 'limit', 180, 180));
  });

  it('sells the NVDA stop at US$125.87 when the day opens at US$126.00, past the US$140 stop', () => {
    expect(after(stop(140), ...beforeTheGap, gap)).toMatchObject(filled('2026-12-15', 'open', 126, 125.87));
  });

  it('sells nothing that day with a US$135 limit, and then waits for US$135', () => {
    expect(after(stopLimit(140, 135), ...beforeTheGap, gap)).toMatchObject({ state: 'waiting', checkedTo: '2026-12-15', stopReachedOn: '2026-12-15' });
  });

  it('sells the stop-limit at US$139.86, not US$145, when the day opens at US$145 and falls to US$138', () => {
    expect(after(stopLimit(140, 135), day('2026-12-09', 145, 146, 138))).toMatchObject(filled('2026-12-09', 'stop', 140, 139.86));
  });

  it('sells the stop-limit at US$135.00 when the day opens at US$130 and its high is US$136', () => {
    expect(after(stopLimit(140, 135), day('2026-12-09', 130, 136, 128))).toMatchObject(filled('2026-12-09', 'limit', 135, 135));
  });
});

describe('a limit', () => {
  it('buys at the open when the day opens below it, and waits when the low stays above it', () => {
    expect(after(buyLimit(180), day('2026-12-09', 170, 174, 168))).toMatchObject(filled('2026-12-09', 'open', 170, 170.17));
    expect(after(buyLimit(180), day('2026-12-09', 185, 187, 180.01))).toMatchObject({ state: 'waiting', checkedTo: '2026-12-09', stopReachedOn: null });
  });

  it('sells the other way round, and never for less than the limit', () => {
    expect(after(sellLimit(200), day('2026-12-09', 195, 201, 194))).toMatchObject(filled('2026-12-09', 'limit', 200, 200));
    expect(after(sellLimit(200), day('2026-12-09', 210, 212, 205))).toMatchObject(filled('2026-12-09', 'open', 210, 209.79));
    expect(after(sellLimit(200), day('2026-12-09', 200, 203, 198))).toMatchObject(filled('2026-12-09', 'open', 200, 200));
    expect(after(sellLimit(200), day('2026-12-09', 195, 199.99, 194))).toMatchObject({ state: 'waiting' });
  });

  it('fills on the first day that reaches it, not the best one', () => {
    expect(after(buyLimit(180), day('2026-12-09', 185, 186, 179), day('2026-12-10', 160, 165, 150))).toMatchObject(filled('2026-12-09', 'limit', 180, 180));
  });
});

describe('a stop', () => {
  it('sells at the stop when the day opens above it and the low reaches it', () => {
    expect(after(stop(140), day('2026-12-09', 145, 146, 138))).toMatchObject(filled('2026-12-09', 'stop', 140, 139.86));
    expect(after(stop(140), day('2026-12-09', 145, 146, 140.01))).toMatchObject({ state: 'waiting' });
  });

  it('keeps part of a cent for a share under a dollar', () => {
    expect(after(stop(0.5), day('2026-12-09', 0.55, 0.56, 0.45))).toMatchObject(filled('2026-12-09', 'stop', 0.5, 0.4995));
  });
});

describe('a stop-limit', () => {
  it('sells at the open when the day opens between the limit and the stop, or on either', () => {
    expect(after(stopLimit(140, 135), day('2026-12-09', 137, 138, 133))).toMatchObject(filled('2026-12-09', 'open', 137, 136.86));
    expect(after(stopLimit(140, 135), day('2026-12-09', 140, 141, 133))).toMatchObject(filled('2026-12-09', 'open', 140, 139.86));
    expect(after(stopLimit(140, 135), day('2026-12-09', 135, 136, 133))).toMatchObject(filled('2026-12-09', 'open', 135, 135));
  });

  it('is a plain sell limit on the days after its stop was reached', () => {
    const passed = day('2026-12-09', 126, 130, 124);
    expect(after(stopLimit(140, 135), passed, day('2026-12-10', 150, 152, 149))).toMatchObject(filled('2026-12-10', 'open', 150, 149.85));
    expect(after(stopLimit(140, 135), passed, day('2026-12-10', 131, 135.5, 130))).toMatchObject(filled('2026-12-10', 'limit', 135, 135));
    expect(after(stopLimit(140, 135), passed, day('2026-12-10', 131, 134, 130))).toMatchObject({ state: 'waiting', checkedTo: '2026-12-10', stopReachedOn: '2026-12-09' });
  });

  it('does not sell at its limit while the stop has not been reached', () => {
    expect(after(stopLimit(140, 135), day('2026-12-09', 150, 155, 145))).toMatchObject({ state: 'waiting', stopReachedOn: null });
  });
});

describe('the usual 0.1%', () => {
  it('never takes a fill past the lowest or highest price of the day', () => {
    // 0.1% off US$140 is US$139.86, and nobody could sell there on a day that never went under US$140.
    expect(after(stop(140), day('2026-12-09', 145, 146, 140))).toMatchObject(filled('2026-12-09', 'stop', 140, 140));
    expect(after(stop(140), day('2026-12-09', 126, 130, 126))).toMatchObject(filled('2026-12-09', 'open', 126, 126));
    expect(after(buyLimit(180), day('2026-12-09', 170, 170, 165))).toMatchObject(filled('2026-12-09', 'open', 170, 170));
  });

  it('is not turned into a gain by rounding to the cent', () => {
    // 1.0033 and 0.1% is 1.0043, which rounds to 1.00: under the lowest price of the first day, and under the open on both.
    expect(after(buyLimit(1.01), day('2026-12-09', 1.0033, 1.02, 1.0033))).toMatchObject(filled('2026-12-09', 'open', 1.0033, 1.0033));
    expect(after(buyLimit(1.01), day('2026-12-09', 1.0033, 1.02, 0.99))).toMatchObject(filled('2026-12-09', 'open', 1.0033, 1.0033));
    // 1.0061 less 0.1% is 1.0051, which rounds to 1.01: over the highest price of the first day, and over the open on both.
    expect(after(stop(1.02), day('2026-12-09', 1.0061, 1.0061, 0.98))).toMatchObject(filled('2026-12-09', 'open', 1.0061, 1.0061));
    expect(after(stop(1.02), day('2026-12-09', 1.0061, 1.03, 0.98))).toMatchObject(filled('2026-12-09', 'open', 1.0061, 1.0061));
  });
});

describe('the days that count', () => {
  it('never counts a day that had opened when the order was placed', () => {
    const days = [day('2026-12-08', 178, 179, 170), day('2026-12-09', 185, 187, 184)];
    expect(after(buyLimit(180), ...days)).toMatchObject({ state: 'waiting', checkedTo: '2026-12-09' });
    expect(after(buyLimit(180), days[0]!)).toMatchObject({ state: 'waiting', checkedTo: null });
  });

  it.each([
    // Ten in the morning on the 9th in Sydney is still the 8th in New York.
    ['AAPL', '2026-12-08T23:00:00Z', '2026-12-08', '2026-12-09'],
    // Nine at night on the 9th in Sydney is five in the morning in New York: that night's session is still to come.
    ['AAPL', '2026-12-09T10:00:00Z', '2026-12-09', '2026-12-09'],
    // A minute before New York opens at 9:30, and as it opens.
    ['AAPL', '2026-12-09T14:29:00Z', '2026-12-09', '2026-12-09'],
    ['AAPL', '2026-12-09T14:30:00Z', '2026-12-09', '2026-12-10'],
    // In July New York's clock is an hour nearer: it opens at 13:30 UTC.
    ['AAPL', '2026-07-08T13:29:00Z', '2026-07-08', '2026-07-08'],
    ['AAPL', '2026-07-08T13:30:00Z', '2026-07-08', '2026-07-09'],
    // An ASX share goes by Sydney's clock and its 10:00 open: 9:59, 10:00 and 10:30 on the morning of the 9th.
    ['BHP.AX', '2026-12-08T22:59:00Z', '2026-12-09', '2026-12-09'],
    ['BHP.AX', '2026-12-08T23:00:00Z', '2026-12-09', '2026-12-10'],
    ['BHP.AX', '2026-12-08T23:30:00Z', '2026-12-09', '2026-12-10'],
    // Before the open on a Saturday, and on Christmas Day, is still a day with no session.
    ['AAPL', '2026-12-12T12:00:00Z', '2026-12-12', '2026-12-14'],
    ['AAPL', '2026-12-25T12:00:00Z', '2026-12-25', '2026-12-28'],
    // Over a weekend, and over Christmas Day and the weekend after it.
    ['AAPL', '2026-12-11T20:00:00Z', '2026-12-11', '2026-12-14'],
    ['AAPL', '2026-12-24T16:00:00Z', '2026-12-24', '2026-12-28'],
  ])('%s placed at %s is placed on %s and counts from %s', (symbol, placedAt, placedOn, firstDay) => {
    expect(orderDays(symbol, placedAt)).toMatchObject({ placedOn, firstDay });
  });

  it('fills in that night\'s session when it was placed before the open, and not when it was placed after it', () => {
    const night = [day('2026-12-09', 185, 187, 179)];
    const placed = (placedAt: string) => after({ ...buyLimit(180), placedAt }, ...night);
    expect(placed('2026-12-09T10:00:00Z')).toMatchObject(filled('2026-12-09', 'limit', 180, 180));
    expect(placed('2026-12-09T15:00:00Z')).toMatchObject({ state: 'waiting', checkedTo: null });

    const bhp = (placedAt: string): WaitingOrder => ({ symbol: 'BHP.AX', placedAt, type: 'limit', side: 'buy', limit: 40 });
    const sydney = { days: [day('2026-12-09', 41, 41.5, 39.8)], lastDayFinished: true };
    // Six in the evening in Sydney on the 9th.
    const later = new Date('2026-12-09T07:00:00Z');
    expect(workOutOrder(bhp('2026-12-08T21:00:00Z'), sydney, 1, later)).toMatchObject(filled('2026-12-09', 'limit', 40, 40));
    expect(workOutOrder(bhp('2026-12-08T23:30:00Z'), sydney, 1, later)).toMatchObject({ state: 'waiting', checkedTo: null });
  });

  it('leaves out a day still trading, and one whose prices are not due yet', () => {
    const wednesday = day('2026-12-09', 185, 187, 184);
    const thursday = day('2026-12-10', 184, 185, 179);
    const midThursday = new Date('2026-12-10T18:00:00Z');
    expect(workOutOrder(buyLimit(180), { days: [wednesday, thursday], lastDayFinished: false }, 1, midThursday)).toMatchObject({ state: 'waiting', checkedTo: '2026-12-09' });
    expect(workOutOrder(buyLimit(180), { days: [wednesday], lastDayFinished: true }, 1, midThursday)).toMatchObject({ state: 'waiting', checkedTo: '2026-12-09' });
    expect(after(buyLimit(180), wednesday, thursday)).toMatchObject({ state: 'filled' });
  });

  it('gives the same fill however much later it is asked for', () => {
    const days = [day('2026-12-09', 185, 187, 179), day('2026-12-10', 150, 155, 149), day('2026-12-11', 190, 199, 189)];
    expect(after(buyLimit(180), ...days)).toEqual(after(buyLimit(180), days[0]!));
  });
});

describe('a day that could not be read', () => {
  const wednesday = day('2026-12-09', 185, 187, 184);
  const friday = day('2026-12-11', 181, 182, 170);

  it('stops the count there, and does not fill from a later day', () => {
    const noRange: Day = { date: '2026-12-10', range: null };
    expect(after(buyLimit(180), wednesday, noRange, friday)).toMatchObject({ state: 'unread', what: { day: '2026-12-10' } });
    expect(after(buyLimit(180), wednesday, friday)).toMatchObject({ state: 'unread', what: { day: '2026-12-10' } });
  });

  it('does not undo a fill from before it', () => {
    expect(after(buyLimit(185), wednesday, friday)).toMatchObject(filled('2026-12-09', 'open', 185, 185));
  });

  it('does not take a holiday for one', () => {
    const placed: WaitingOrder = { ...buyLimit(180), placedAt: '2026-12-23T20:00:00Z' };
    expect(after(placed, day('2026-12-24', 185, 187, 184), day('2026-12-28', 185, 187, 184))).toMatchObject({ state: 'waiting', checkedTo: '2026-12-28' });
  });

  it('is every day when the source has none for the name', () => {
    expect(workOutOrder(buyLimit(180), { days: [], lastDayFinished: true }, 1, evening('2026-12-11'))).toMatchObject({ state: 'unread', what: { day: '2026-12-09' } });
  });
});

describe('90 days', () => {
  /** Quiet trading days from the 9th of December up to `to`, with any of them changed. */
  const quiet = (to: string, ...changed: Day[]): Day[] => {
    const days: Day[] = [];
    for (let on = '2026-12-09'; on <= to; on = plusDays(on, 1)) if (isTradingDayOn(on, 'US')) days.push(changed.find((one) => one.date === on) ?? day(on, 190, 191, 189));
    return days;
  };
  const asked = (days: Day[], now: Date) => workOutOrder(buyLimit(180), { days, lastDayFinished: true }, 1, now);

  it('says the last day from the start', () => {
    // 23 days to the end of December, 31 in January, 28 in February and 8 in March.
    expect(orderDays('AAPL', TUESDAY).endsOn).toBe('2027-03-08');
    expect(after(buyLimit(180), day('2026-12-08', 190, 191, 189)).days.endsOn).toBe('2027-03-08');
  });

  it('can fill on the last day, and is over the day after', () => {
    const reached = (date: string) => day(date, 185, 186, 179);
    expect(asked(quiet('2027-03-08'), evening('2027-03-08'))).toMatchObject({ state: 'waiting' });
    expect(asked(quiet('2027-03-08'), new Date('2027-03-09T15:00:00Z'))).toMatchObject({ state: 'ended', unreadDay: null });
    expect(asked(quiet('2027-03-19', reached('2027-03-08')), evening('2027-03-19'))).toMatchObject(filled('2027-03-08', 'limit', 180, 180));
    expect(asked(quiet('2027-03-19', reached('2027-03-09')), evening('2027-03-19'))).toMatchObject({ state: 'ended', unreadDay: null });
  });

  it('ends an order with an unread day too, and names the day', () => {
    const days = quiet('2027-03-19', { date: '2027-01-14', range: null });
    expect(asked(days, evening('2027-03-08'))).toMatchObject({ state: 'unread', what: { day: '2027-01-14' } });
    expect(asked(days, evening('2027-03-19'))).toMatchObject({ state: 'ended', unreadDay: '2027-01-14' });
  });
});

describe('a share split while the order waits', () => {
  it('puts the order in the shares the days are counted in', () => {
    // US$180 is US$18 after a 10-for-1 split. Left at US$180 it would have bought at the first open.
    const days = [day('2026-12-09', 19, 19.2, 18.8), day('2026-12-10', 18.4, 18.5, 17.96)];
    expect(workOutOrder(buyLimit(180), { days, lastDayFinished: true }, 10, evening('2026-12-10'))).toMatchObject(filled('2026-12-10', 'limit', 18, 18));
    const fell = [day('2026-12-09', 13, 13.6, 12.8)];
    expect(workOutOrder(stopLimit(140, 135), { days: fell, lastDayFinished: true }, 10, evening('2026-12-09'))).toMatchObject(filled('2026-12-09', 'limit', 13.5, 13.5));
  });

  it('is not guessed when the splits could not be read', () => {
    const days = [day('2026-12-09', 170, 174, 168)];
    expect(workOutOrder(buyLimit(180), { days, lastDayFinished: true }, null, evening('2026-12-09'))).toMatchObject({ state: 'unread', what: 'splits' });
  });
});

describe('an order no ticket can place', () => {
  it.each([
    ['a limit above its stop', stopLimit(140, 145)],
    ['a price of nought', buyLimit(0)],
    ['a price that is not a number', stop(Number.NaN)],
    ['no time it was placed', { ...buyLimit(180), placedAt: '' }],
  ])('is refused: %s', (_name, order) => {
    expect(() => after(order, day('2026-12-09', 150, 151, 149))).toThrow();
  });
});
