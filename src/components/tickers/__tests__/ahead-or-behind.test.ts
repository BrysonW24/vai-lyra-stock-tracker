/** A stock against its sector and its index: the sums, the months, and what is said when something is missing. */
import { describe, expect, it } from 'vitest';
import { leadSides, type SideInput } from '../ahead-or-behind';
import type { Closes } from '../how-it-is-doing';

function weekdays(first: string, last: string): string[] {
  const days: string[] = [];
  for (let at = Date.parse(`${first}T00:00:00Z`); at <= Date.parse(`${last}T00:00:00Z`); at += 86_400_000) {
    const day = new Date(at);
    if (day.getUTCDay() !== 0 && day.getUTCDay() !== 6) days.push(day.toISOString().slice(0, 10));
  }
  return days;
}
/** Made-up closes: the price holds up to and on each turn day, and is the next price from the day after. */
const steps = (dates: string[], start: number, turns: Array<[string, number]> = []): Closes => ({
  dates,
  closes: dates.map((day) => turns.reduce((price, [turn, after]) => (day > turn ? after : price), start)),
  lastDayFinished: true,
});

const DAYS = weekdays('2025-06-02', '2026-12-23');
// Over the six months to 23 Dec 2026: Northwind Robotics +28.4%, its sector's fund +17.2%, the index +9%.
const STOCK = steps(DAYS, 100, [['2026-08-03', 95], ['2026-12-01', 128.4]]);
const FUND = steps(DAYS, 200, [['2026-10-01', 234.4]]);
const INDEX = steps(DAYS, 5000, [['2026-10-01', 5450]]);
const sector = (closes: Closes | null): SideInput => ({ id: 'sector', tab: 'Technology', against: 'the technology fund', name: 'Technology sector fund (XLK)', closes });
const index = (closes: Closes | null): SideInput => ({ id: 'index', tab: 'S&P 500', against: 'the S&P 500', name: 'S&P 500', closes });

describe('a stock against its sector and its index', () => {
  const [mine, market] = leadSides('NWR', STOCK, [sector(FUND), index(INDEX)]);
  const six = mine!.views.find(({ span }) => span === '6M')!;

  it('divides one move by the other, so +28.4% beside +17.2% is 9.6% ahead and not 11.2', () => {
    expect(six).toMatchObject({ label: 'Ahead of the technology fund', figure: '+9.6%', tone: 'up', over: 'over 6 months' });
    expect(six.each).toEqual([
      { name: 'NWR', text: '+28.4%', tone: 'up' },
      { name: 'Technology sector fund (XLK)', text: '+17.2%', tone: 'up' },
      { name: 'S&P 500', text: '+9.0%', tone: 'up' },
    ]);
    expect(market!.views.find(({ span }) => span === '6M')).toMatchObject({ label: 'Ahead of the S&P 500', figure: '+17.8%' });
  });

  it('starts the line level and ends it at the figure', () => {
    expect(six.points[0]).toBe(0);
    expect(six.points.at(-1)).toBeCloseTo(9.56, 2);
    expect(six.days).toEqual(['23 Jun', '22 Sep', '23 Dec']);
    expect(six.through).toBe('2026-12-23');
  });

  it('names each month by its last day, and counts the months it did better in from the same figures', () => {
    // 3 Aug falls in the month to 23 Aug, a Sunday, so that month ends on Friday the 21st.
    expect(six.months.map(({ name, text }) => `${name} ${text}`)).toEqual(['To 23 Jul 0.0%', 'To 21 Aug -5.0%', 'To 23 Sep 0.0%', 'To 23 Oct -14.7%', 'To 23 Nov 0.0%', 'To 23 Dec +35.2%']);
    expect(six.better).toBe('Did better in 1 of the 6 months');
    expect(six.heard).toBe('NWR is 9.6% ahead of the technology fund, over 6 months. Did better in 1 of the 6 months.');
  });

  it('the months, one after another, make the whole move', () => {
    const whole = six.months.reduce((product, { value }) => product * (1 + value / 100), 1);
    expect((whole - 1) * 100).toBeCloseTo(9.56, 0);
  });

  it('says behind when both fell and the stock fell further, and level when they moved together', () => {
    const fell = steps(DAYS, 100, [['2026-10-01', 80]]);
    const less = steps(DAYS, 100, [['2026-10-01', 90]]);
    const [behind] = leadSides('NWR', fell, [sector(less)]);
    expect(behind!.views.find(({ span }) => span === '6M')).toMatchObject({ label: 'Behind the technology fund', figure: '-11.1%', tone: 'down' });
    const [level] = leadSides('NWR', fell, [sector(fell)]);
    expect(level!.views.find(({ span }) => span === '6M')).toMatchObject({ label: 'Level with the technology fund', figure: '0.0%', tone: 'flat' });
  });

  it('offers only the spans both have prices for', () => {
    expect(mine!.views.map(({ span }) => span)).toEqual(['3M', '6M', '1Y']);
    const listed = steps(weekdays('2026-08-03', '2026-12-23'), 20);
    expect(leadSides('KSL', listed, [sector(FUND)])[0]!.views.map(({ span }) => span)).toEqual(['3M']);
  });

  it('shows every day there is for a stock under three months old, with no months to count', () => {
    const listed = steps(weekdays('2026-12-18', '2026-12-23'), 20, [['2026-12-21', 21]]);
    const [side] = leadSides('KSL', listed, [index(INDEX)]);
    expect(side!.views).toHaveLength(1);
    expect(side!.views[0]).toMatchObject({ span: null, figure: '+5.0%', over: '4 days of prices so far', better: null, months: [], days: ['18 Dec', '23 Dec'], eachTitle: 'Each on its own, so far' });
  });

  it('leaves out the months a suspended share did not trade in, and counts only the rest', () => {
    const traded = DAYS.filter((day) => day < '2026-08-05' || day > '2026-11-10');
    const [side] = leadSides('NWR', steps(traded, 100, [['2026-12-01', 120]]), [sector(steps(DAYS, 200))]);
    const view = side!.views.find(({ span }) => span === '6M')!;
    expect(view.months.map(({ name, text }) => `${name} ${text}`)).toEqual(['To 23 Jul 0.0%', 'To 4 Aug 0.0%', 'To 23 Nov 0.0%', 'To 23 Dec +20.0%']);
    expect(view.better).toBe('Did better in 1 of the 4 months it traded in');
  });

  it('says a line with only its last days is not read, so an old stock never passes for a new listing', () => {
    const [side] = leadSides('NWR', STOCK, [sector(steps(weekdays('2026-12-11', '2026-12-23'), 200))]);
    expect(side).toEqual({ id: 'sector', tab: 'Technology', views: [], unread: true });
  });

  it('keeps the row of a line with no price for the first or the last day, and names the day', () => {
    const rowFor = (missing: string) => {
      const kept = DAYS.filter((day) => day !== missing);
      const [side] = leadSides('NWR', STOCK, [sector(FUND), index(steps(kept, 5000))]);
      return side!.views.find(({ span }) => span === '6M')!.each[2];
    };
    expect(rowFor('2026-12-23')).toEqual({ name: 'S&P 500', text: 'No figure', tone: 'flat', missing: 'No price for 23 Dec' });
    expect(rowFor('2026-06-23')).toEqual({ name: 'S&P 500', text: 'No figure', tone: 'flat', missing: 'No price for 23 Jun' });
  });

  it('has nothing to draw from one shared day', () => {
    expect(leadSides('KSL', steps(['2026-12-23'], 20), [index(INDEX)])).toEqual([{ id: 'index', tab: 'S&P 500', views: [], unread: false }]);
  });

  it('leaves out a day still trading', () => {
    const trading = { ...STOCK, closes: [...STOCK.closes.slice(0, -1), 500], lastDayFinished: false };
    expect(leadSides('NWR', trading, [sector(FUND)])[0]!.views.every(({ through }) => through === '2026-12-22')).toBe(true);
  });

  it('says a line that did not come back, or stopped long ago, is not read, and says so in the other side\'s list', () => {
    const old = steps(weekdays('2025-06-02', '2026-11-30'), 200);
    for (const closes of [null, old]) {
      const [unread, other] = leadSides('NWR', STOCK, [sector(closes), index(INDEX)]);
      expect(unread).toEqual({ id: 'sector', tab: 'Technology', views: [], unread: true });
      expect(other!.views.find(({ span }) => span === '6M')!.each).toEqual([
        { name: 'NWR', text: '+28.4%', tone: 'up' },
        { name: 'Technology sector fund (XLK)', text: 'No figure', tone: 'flat', missing: 'Its prices did not load' },
        { name: 'S&P 500', text: '+9.0%', tone: 'up' },
      ]);
    }
  });
});
