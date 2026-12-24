import { describe, expect, it } from 'vitest';
import { doingOver, doingViews, indexFor, monthsBefore, type Closes } from '../how-it-is-doing';

/** Every weekday from `first` to `last`, as an exchange's daily closes. Made-up figures. */
function weekdays(first: string, last: string): string[] {
  const days: string[] = [];
  for (let at = Date.parse(`${first}T00:00:00Z`); at <= Date.parse(`${last}T00:00:00Z`); at += 86_400_000) {
    const day = new Date(at);
    if (day.getUTCDay() !== 0 && day.getUTCDay() !== 6) days.push(day.toISOString().slice(0, 10));
  }
  return days;
}

/** A straight line of closes between two prices, so the close on any day is easy to work out by hand. */
function closes(dates: string[], from: number, to: number, lastDayFinished = true): Closes {
  return { dates, closes: dates.map((_, place) => from + ((to - from) * place) / (dates.length - 1)), lastDayFinished };
}

/** Closes that sit at `before` up to and on `turn`, then at `after`: the change over a span is exact. */
function step(dates: string[], turn: string, before: number, after: number, lastDayFinished = true): Closes {
  return { dates, closes: dates.map((day) => (day <= turn ? before : after)), lastDayFinished };
}

// Wed 23 Dec 2026 is the last finished session; a year earlier, 23 Dec 2025, is a Tuesday.
const FIVE_YEARS = weekdays('2021-12-24', '2026-12-23');

describe('how a stock is doing against its index', () => {
  it('gives the year for the stock, the index beside it, and the gap between the two', () => {
    const view = doingOver('1Y', 'NWR', step(FIVE_YEARS, '2025-12-23', 100, 138), 'S&P 500', step(FIVE_YEARS, '2025-12-23', 5000, 5550));
    expect(view?.label).toBe('Past year');
    expect(view?.figure).toBe('+38%');
    expect(view?.against).toBe('S&P 500 +11%, so 27 points ahead');
    expect(view?.own[0]).toBe(0);
    expect(view?.index?.[0]).toBe(0);
    expect(view?.own.at(-1)).toBe(38);
    expect(view?.heard).toBe('NWR +38% over the past year, S&P 500 +11%.');
  });

  it('works the gap out from the two figures as printed, so the line adds up', () => {
    // 37.6 prints as 38 and 11.4 as 11: the screen says 27, though the unrounded gap is 26.2.
    const view = doingOver('1Y', 'NWR', step(FIVE_YEARS, '2025-12-23', 100, 137.6), 'S&P 500', step(FIVE_YEARS, '2025-12-23', 1000, 1114));
    expect(view?.figure).toBe('+38%');
    expect(view?.against).toBe('S&P 500 +11%, so 27 points ahead');
  });

  it('says behind, level and one point in plain words', () => {
    const behind = doingOver('1Y', 'KSL', step(FIVE_YEARS, '2025-12-23', 100, 88), 'S&P 500', step(FIVE_YEARS, '2025-12-23', 100, 111));
    expect(behind?.figure).toBe('-12%');
    expect(behind?.against).toBe('S&P 500 +11%, so 23 points behind');
    const level = doingOver('1Y', 'KSL', step(FIVE_YEARS, '2025-12-23', 100, 111), 'S&P 500', step(FIVE_YEARS, '2025-12-23', 100, 111));
    expect(level?.against).toBe('S&P 500 +11%, so level with it');
    const one = doingOver('1Y', 'HGD.AX', step(FIVE_YEARS, '2025-12-23', 100, 108), 'ASX 200', step(FIVE_YEARS, '2025-12-23', 100, 107));
    expect(one?.against).toBe('ASX 200 +7%, so 1 point ahead');
    const flat = doingOver('1Y', 'KSL', step(FIVE_YEARS, '2025-12-23', 100, 99.8), 'S&P 500', null);
    expect(flat?.figure).toBe('0%');
  });

  it('measures from the last close before a first day that was not a trading day', () => {
    // The last close is Mon 21 Dec 2026. A month before is Sat 21 Nov, so the start is Friday 20 Nov's close.
    const dates = weekdays('2021-12-24', '2026-12-21');
    const own = step(dates, '2026-11-20', 50, 55);
    const view = doingOver('1M', 'NWR', own, 'S&P 500', null);
    expect(view?.figure).toBe('+10%');
    // The first point is that Friday's close, then every session after it.
    expect(view?.own.length).toBe(weekdays('2026-11-20', '2026-12-21').length);
  });

  it('ends both lines on the last day both have when the index is a day behind', () => {
    const own = step(FIVE_YEARS, '2026-12-22', 100, 150); // the stock jumped on its last day
    const index = step(weekdays('2021-12-24', '2026-12-22'), '2025-12-22', 100, 110);
    const view = doingOver('1Y', 'NWR', own, 'S&P 500', index);
    // Measured to 22 Dec, the day before the jump, from 22 Dec 2025.
    expect(view?.figure).toBe('0%');
    expect(view?.against).toBe('S&P 500 +10%, so 10 points behind');
    expect(view?.own.length).toBe(view?.index?.length);
  });

  it('leaves a day that is still trading out of both lines', () => {
    const own = step(FIVE_YEARS, '2026-12-22', 100, 150, false);
    const index = step(FIVE_YEARS, '2026-12-22', 100, 150, false);
    const view = doingOver('1M', 'NWR', own, 'S&P 500', index);
    expect(view?.figure).toBe('0%');
    expect(view?.against).toBe('S&P 500 0%, so level with it');
  });

  it('shows the stock alone when the index was not read, or stops more than a week short', () => {
    const own = step(FIVE_YEARS, '2025-12-23', 100, 138);
    const alone = doingOver('1Y', 'NWR', own, 'S&P 500', null);
    expect(alone?.figure).toBe('+38%');
    expect(alone?.against).toBeNull();
    expect(alone?.index).toBeNull();
    expect(alone?.heard).toBe('NWR +38% over the past year.');
    const stale = doingOver('1Y', 'NWR', own, 'S&P 500', step(weekdays('2021-12-24', '2026-12-10'), '2025-12-23', 100, 111));
    expect(stale?.figure).toBe('+38%');
    expect(stale?.index).toBeNull();
  });

  it('shows the stock alone when the index does not reach back to the first day', () => {
    const own = step(FIVE_YEARS, '2025-12-23', 100, 138);
    const short = closes(weekdays('2026-06-01', '2026-12-23'), 100, 111);
    expect(doingOver('1Y', 'NWR', own, 'S&P 500', short)?.against).toBeNull();
    expect(doingOver('3M', 'NWR', own, 'S&P 500', short)?.against).not.toBeNull();
  });

  it('breaks the index line on a day the index has no close', () => {
    const index = step(FIVE_YEARS, '2025-12-23', 100, 111);
    const gap = index.dates.indexOf('2026-12-14');
    const holed: Closes = { dates: index.dates.filter((_, place) => place !== gap), closes: index.closes.filter((_, place) => place !== gap), lastDayFinished: true };
    const view = doingOver('1M', 'NWR', step(FIVE_YEARS, '2025-12-23', 100, 138), 'S&P 500', holed);
    const days = weekdays('2026-11-23', '2026-12-23');
    expect(view?.index?.[days.indexOf('2026-12-14')]).toBeNull();
    expect(view?.index?.at(-1)).toBe(0);
  });

  it('offers only the spans a newer listing reaches back for', () => {
    // Listed on 3 Aug 2026: three months and one month are covered, a year is not.
    const listed = closes(weekdays('2026-08-03', '2026-12-23'), 20, 30);
    expect(doingViews('KSL', listed, 'S&P 500', null).map((view) => view.span)).toEqual(['1M', '3M']);
    // Listed last week: no span at all, so the card has nothing to draw.
    expect(doingViews('KSL', closes(weekdays('2026-12-16', '2026-12-23'), 20, 30), 'S&P 500', null)).toEqual([]);
  });

  it('gives no year from a read that starts the day after the year began', () => {
    // A one-year read from the source starts on 24 Dec 2025, a day after the day the year is measured from.
    const oneYearRead = closes(weekdays('2025-12-24', '2026-12-23'), 100, 138);
    expect(doingOver('1Y', 'NWR', oneYearRead, 'S&P 500', null)).toBeNull();
  });

  it('puts three dates along the foot, with the year where the span crosses one', () => {
    const own = step(FIVE_YEARS, '2025-12-23', 100, 138);
    expect(doingOver('1Y', 'NWR', own, 'S&P 500', null)?.days).toEqual(['Dec 2025', 'Jun', 'Dec']);
    expect(doingOver('3M', 'NWR', own, 'S&P 500', null)?.days).toEqual(['23 Sep', '6 Nov', '23 Dec']);
    const overNewYear = step(weekdays('2021-12-24', '2027-01-20'), '2026-01-20', 100, 138);
    expect(doingOver('1M', 'NWR', overNewYear, 'S&P 500', null)?.days).toEqual(['18 Dec 2026', '4 Jan', '20 Jan']);
  });

  it('counts months back by the calendar, and stops at a month end that has no such day', () => {
    expect(monthsBefore('2026-12-23', 12)).toBe('2025-12-23');
    expect(monthsBefore('2026-05-31', 3)).toBe('2026-02-28');
    expect(monthsBefore('2028-03-31', 1)).toBe('2028-02-29');
    expect(monthsBefore('2026-01-15', 1)).toBe('2025-12-15');
  });

  it('sets a US stock beside the S&P 500, an Australian one beside the ASX 200, and any other listing beside nothing', () => {
    expect(indexFor('NVDA')).toEqual({ symbol: '^GSPC', name: 'S&P 500' });
    expect(indexFor('brk.b')).toEqual({ symbol: '^GSPC', name: 'S&P 500' });
    expect(indexFor('CBA.AX')).toEqual({ symbol: '^AXJO', name: 'ASX 200' });
    expect(indexFor('SHEL.L')).toBeNull();
    expect(indexFor('7203.T')).toBeNull();
  });
});
