import { describe, expect, it } from 'vitest';
import { doingViews, type Closes } from '../how-it-is-doing';
import { numberDots, pinsOn } from '../numbered-dots';
import { whatIsNew, type NewItem, type NewReason } from '../what-is-new';

/** Weekdays to 23 Dec 2026, but for the two New York holidays the tests come near. The company is made up. */
const HOLIDAYS = ['2026-09-07', '2026-11-26'];
const dates: string[] = [];
for (let at = Date.parse('2025-06-02T00:00:00Z'); at <= Date.parse('2026-12-23T00:00:00Z'); at += 86_400_000) {
  const day = new Date(at).toISOString().slice(0, 10);
  if (![0, 6].includes(new Date(at).getUTCDay()) && !HOLIDAYS.includes(day)) dates.push(day);
}
const CLOSES: Closes = { dates, closes: dates.map((_, place) => 100 + place), lastDayFinished: true };
const VIEWS = doingViews('NWR', CLOSES, '', null);
const longest = VIEWS[VIEWS.length - 1]!;

const buy = (date: string, valueUsd = 1_000_000): NewReason => ({ kind: 'insider_buy', symbol: 'NWR', role: 'officer', date, dateIs: 'traded', valueUsd, shares: 5400, sourceUrl: `https://www.sec.gov/${date}.xml`, readAt: '2026-12-23T02:00:00Z' });
const award = (date: string, more: Partial<Extract<NewReason, { kind: 'gov_award' }>> = {}): NewReason => ({ kind: 'gov_award', symbol: 'NWR', agency: 'US Army', purpose: 'Warehouse robots', date, amountUsd: 48_000_000, sourceUrl: `https://www.usaspending.gov/${date}`, readAt: '2026-12-23T02:00:00Z', ...more });
const RESULTS: NewItem = { id: 'results', kind: 'results', title: 'Sales up 22% on a year earlier', meta: 'Results · filed 12 Nov', value: 'US$412m', href: 'https://www.sec.gov/r', day: '2026-11-12', dated: { kind: 'published', day: '2026-11-12' } };

const numbered = (items: NewItem[]) => numberDots(items, longest, CLOSES, 'NWR');
/** The number each row starts with, top row first; null for a row with no dot. */
const down = (items: NewItem[]) => items.map((item) => numbered(items).rows[item.id] ?? null);

describe('the numbers on the line and on the rows', () => {
  it('counts up from the oldest, and the rows run the other way', () => {
    const items = whatIsNew([buy('2026-12-10'), award('2026-09-11'), buy('2026-04-14')]);
    expect(down(items)).toEqual([3, 2, 1]);
    expect(numbered(items).dots).toEqual([
      { number: 1, session: '2026-04-14', title: 'An officer bought shares', detail: '14 Apr · US$1.0m' },
      { number: 2, session: '2026-09-11', title: 'US Army contract', detail: '11 Sep · US$48m so far, read 23 Dec' },
      { number: 3, session: '2026-12-10', title: 'An officer bought shares', detail: '10 Dec · US$1.0m' },
    ]);
  });

  it('gives results known only by their day a row and no dot, and takes no number for them', () => {
    const items = whatIsNew([buy('2026-12-10'), award('2026-09-11')], RESULTS);
    expect(down(items)).toEqual([2, null, 1]);
  });

  it('gives no dot to a contract dated by the day its work starts, or to a day the market was shut', () => {
    expect(down(whatIsNew([award('2026-09-11', { dateIs: 'started' }), buy('2026-10-10')]))).toEqual([null, null]);
  });

  it('marks the five newest that have a place, and leaves the older rows without', () => {
    const items = whatIsNew(['2026-12-10', '2026-10-28', '2026-09-11', '2026-07-22', '2026-06-03', '2026-04-14'].map((day) => buy(day)));
    // 28 Oct is too close to 10 Dec to have a dot of its own, and 22 Jul to 11 Sep: those rows carry the newer one's number.
    expect(down(items)).toEqual([3, 3, 2, 2, 1, null]);
  });

  it('dots too close to press apart share one, on the newest day and with its number, and both rows carry it', () => {
    const items = whatIsNew([buy('2026-12-10'), buy('2026-12-02', 330_000), award('2026-09-11')]);
    expect(down(items)).toEqual([2, 2, 1]);
    expect(numbered(items).dots.map((dot) => [dot.number, dot.session])).toEqual([[1, '2026-09-11'], [2, '2026-12-10']]);
  });

  it('numbers the dots from 1 with none left out, so two items on one dot are both 1', () => {
    const items = whatIsNew([buy('2026-12-10'), award('2026-12-02')]);
    expect(down(items)).toEqual([1, 1]);
    expect(numbered(items).dots.map((dot) => dot.number)).toEqual([1]);
    const many = numbered(whatIsNew(['2026-12-22', '2026-12-10', '2026-09-11', '2026-08-13', '2026-04-14'].map((day) => buy(day)))).dots;
    expect(many.map((dot) => dot.number)).toEqual(many.map((_, place) => place + 1));
  });

  it('a third item far enough from the shared dot keeps its own, however near it is to the second', () => {
    // 10 Dec to 28 Oct is under 54 days of trading, and to 11 Sep is over: the second joins the first and the third does not.
    const items = whatIsNew([buy('2026-12-10'), buy('2026-10-28'), buy('2026-09-11')]);
    expect(down(items)).toEqual([2, 2, 1]);
  });

  it('leaves every two dots a full press area apart on the narrowest phone, on every span', () => {
    const everyMonth = ['2026-12-22', '2026-11-20', '2026-10-28', '2026-09-11', '2026-08-13', '2026-07-22', '2026-06-03', '2026-04-14', '2026-02-10'];
    for (let from = 0; from < everyMonth.length - 1; from += 1) {
      const { dots } = numbered(whatIsNew(everyMonth.slice(from).map((day) => buy(day))));
      for (const view of VIEWS) {
        const at = pinsOn(view, dots, dates).map((pin) => (pin.at / (view.own.length - 1)) * 206);
        at.slice(1).forEach((x, place) => expect(x - at[place]!).toBeGreaterThanOrEqual(44));
      }
    }
  });

  it('keeps the numbers of the longest span on a shorter one, and shows only the dots that fall in it', () => {
    const items = whatIsNew([buy('2026-12-22'), award('2026-10-02'), buy('2026-04-14')]);
    const { dots } = numbered(items);
    const shown = VIEWS.map((view) => pinsOn(view, dots, dates));
    expect(VIEWS.map((view) => view.span)).toEqual(['1M', '3M', '1Y']);
    expect(shown.map((pins) => pins.map((pin) => pin.number))).toEqual([[3], [2, 3], [1, 2, 3]]);
    // On every span the dot sits at its own day's height on that span's line.
    VIEWS.forEach((view, place) => {
      const start = dates.indexOf(view.through) - view.own.length + 1;
      for (const pin of shown[place]!) expect(dates[start + pin.at]).toBe(dots.find((dot) => dot.number === pin.number)!.session);
    });
  });

  it('has no dots with nothing new, or for a stock with no line', () => {
    expect(numbered([])).toEqual({ dots: [], rows: {} });
    expect(numberDots(whatIsNew([buy('2026-12-10')]), undefined, CLOSES, 'NWR')).toEqual({ dots: [], rows: {} });
  });

  it('never says the price moved because of an item', () => {
    const { dots } = numbered(whatIsNew([buy('2026-12-10'), award('2026-09-11')]));
    for (const dot of dots) expect(`${dot.title} ${dot.detail}`).not.toMatch(/because|after|sent|%/i);
  });
});
