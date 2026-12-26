import { describe, expect, it } from 'vitest';
import { demoDashboardData } from '@/lib/demo-data';
import { pathValueOn } from '@/lib/goal';
import { colourSales } from '@/lib/goal-colour';
import type { DepositMonth } from '@/lib/goal-deposits';
import type { SavedGoal } from '@/lib/goal-input';
import { addedSince, barScale, firstLookOf, goalWhy, indexMove, marketLine, pathNow, pathRestarted, sameSpan, sharesSince, sinceWords, unreadWords, whyTitle, type SharesMoved } from '@/lib/goal-why';
import type { PortfolioHolding } from '@/types/scanner';

/** A$250,000 by June 2034 from A$82,000 on 24 Jun 2026, with A$500 a month. Read six months in. */
const goal: SavedGoal = { kind: 'amount', targetValue: 250_000, targetDate: '2034-06-30', startAmount: 82_000, startDate: '2026-06-24', monthlyAddition: 500, additionDay: 24, currency: 'AUD' };
const TODAY = '2026-12-25';
const month = (at: string, over: Partial<DepositMonth> = {}): DepositMonth => ({ month: `2026-${at}-01`, agreedAmount: 500, currency: 'AUD', dueOn: `2026-${at}-24`, askedOn: `2026-${at}-25`, answer: 'added', reason: null, answeredOn: `2026-${at}-25`, ...over });
const toNovember = ['07', '08', '09', '10', '11'].map((at) => month(at));

const held = (symbol: string, over: Partial<PortfolioHolding>): PortfolioHolding => ({ ...demoDashboardData.portfolio[0]!, splitNote: undefined, splitUnclear: undefined, splitCheck: undefined, retired: undefined, symbol, currency: 'AUD', quantity: 100, averagePrice: 10, currentPrice: 45, purchaseDate: '2026-01-05', ...over });
const close = (price: number) => ({ dates: ['2026-06-23', '2026-06-24', '2026-12-24'], closes: [1, price, 2] });
const rate = (currency: string) => (currency === 'AUD' ? 1 : currency === 'USD' ? 1.5 : null);
const BHP = held('BHP.AX', {});
const NVDA = held('NVDA', { currency: 'USD', quantity: 10, averagePrice: 100, currentPrice: 120, purchaseDate: '2026-09-01' });
type Asked = Parameters<typeof sharesSince>[0];
const base: Asked = { holdings: [BHP, NVDA], sold: [], buys: [], closes: { 'BHP.AX': close(40), NVDA: close(90) }, rate, startDate: goal.startDate };
const read = (over: Partial<Asked> = {}) => sharesSince({ ...base, ...over });
const whole = (over: Partial<Asked> = {}): SharesMoved => {
  const since = read(over);
  if ('unread' in since) throw new Error(`not read: ${since.unread.symbol} ${since.unread.missing}`);
  return since;
};

describe('where they stand on the path', () => {
  it('counts both what they have and the path from the day it started', () => {
    const path = pathNow(goal, TODAY, 87_100)!;
    expect(path).toMatchObject({ status: 'behind', from: '24 Jun', since: 5_100, firstDay: false, firstLook: '2026-07-24' });
    expect(path.pathSince).toBeCloseTo(pathValueOn(goal, TODAY)! - 82_000);
    expect(path.gap).toBeCloseTo(path.since - path.pathSince);
    expect(whyTitle(path)).toBe('Why you are behind');
    expect(whyTitle(pathNow(goal, TODAY, 95_000)!)).toBe('Why you are ahead');
    expect(whyTitle(pathNow(goal, TODAY, pathValueOn(goal, TODAY)!)!)).toBe('You are on your path');
  });

  it('is no path when the goal is reached, its date has passed or it has none', () => {
    expect(pathNow(goal, TODAY, 250_000)).toBeNull();
    expect(pathNow(goal, '2034-08-01', 200_000)).toBeNull();
    expect(pathNow({ ...goal, targetDate: null }, TODAY, 90_000)).toBeNull();
  });

  it('has nothing to compare on its first day, and looks a month on', () => {
    const path = pathNow(goal, goal.startDate, 82_000)!;
    expect(path.firstDay).toBe(true);
    expect(whyTitle(path)).toBe('Why you are ahead or behind');
    const assumes = firstLookOf(goal, path);
    expect(assumes.added).toBe(500);
    expect(assumes.grew).toBeGreaterThan(0);
    expect(goal.startAmount + assumes.added + assumes.grew).toBeCloseTo(pathValueOn(goal, '2026-07-24')!);
  });

  it('says which day it counts from, and when an answer started the path again', () => {
    const path = pathNow(goal, TODAY, 87_100)!;
    expect(sinceWords(path, false)).toBe('Since you set it, 24 Jun 2026');
    const answered = month('05', { answer: 'skipped', answeredOn: '2026-06-24', pathStartOn: '2026-01-10', pathStartAmount: 80_000 });
    expect(pathRestarted(goal, [answered])).toBe(true);
    // On the reader's own day of the month a path starts from the day before.
    expect(pathRestarted(goal, [{ ...answered, answeredOn: '2026-06-25' }])).toBe(true);
    // A goal set again since then starts from the day it was set.
    expect(pathRestarted({ startDate: '2026-08-02' }, [answered])).toBe(false);
    expect(pathRestarted(goal, [month('07')])).toBe(false);
    expect(sinceWords(path, true)).toBe('Since your path started again, 24 Jun 2026');
  });
});

describe('what was added', () => {
  it('is what they said, against the monthly amount for each whole month', () => {
    expect(addedSince(goal, toNovember, TODAY)).toEqual({ said: 2_500, assumed: 3_000, unanswered: [{ month: '2026-12-01', amount: 500 }], asking: true, neverAsked: 0 });
    expect(addedSince(goal, [...toNovember, month('12', { addedAmount: 650 })], TODAY)).toMatchObject({ said: 3_150, unanswered: [], asking: false });
  });

  it('counts a skipped month, a promise to double and no answer as nothing added', () => {
    const months = [month('10', { answer: 'skipped' }), month('11', { answer: 'double_next' }), month('12', { answer: null, answeredOn: null })];
    expect(addedSince(goal, months, TODAY)).toMatchObject({ said: 0, unanswered: [{ month: '2026-12-01', amount: 500 }], asking: false, neverAsked: 3 });
  });

  it('leaves out a month from before the path, and one in another currency', () => {
    expect(addedSince(goal, [month('06'), month('12', { currency: 'USD' })], TODAY)).toMatchObject({ said: 0, unanswered: [], neverAsked: 5 });
  });

  it('asks nothing of someone who adds nothing each month', () => {
    expect(addedSince({ ...goal, monthlyAddition: 0 }, [], TODAY)).toEqual({ said: 0, assumed: 0, unanswered: [], asking: false, neverAsked: 0 });
  });
});

describe('what the shares did', () => {
  it('counts each from its close on the first day, or from what was paid when bought since, in the goal’s currency', () => {
    const since = whole();
    // 100 x (45 - 40), and 10 x (120 - 100) at 1.5.
    expect(since.shares).toEqual([{ symbol: 'BHP.AX', change: 500, soldOn: null }, { symbol: 'NVDA', change: 300, soldOn: null }]);
    expect(since.moved).toBe(800);
    expect(since.pct).toBeCloseTo((800 / 5_500) * 100);
  });

  it('counts a share sold since then up to its sale, and leaves out one sold before', () => {
    const sale = { symbol: 'CBA.AX', currency: 'AUD', quantity: 5, boughtPrice: 60, boughtOn: '2026-02-01', soldOn: '2026-10-01', soldPrice: 90 };
    const closes = { ...base.closes, 'CBA.AX': close(100) };
    expect(whole({ sold: [sale], closes }).shares.at(-1)).toEqual({ symbol: 'CBA.AX', change: -50, soldOn: '2026-10-01' });
    expect(whole({ sold: [{ ...sale, soldOn: '2026-06-24' }], closes }).shares).toHaveLength(2);
    // Part of it sold and part still held is one row, still held.
    expect(whole({ sold: [{ ...sale, symbol: 'BHP.AX' }] }).shares.find((share) => share.symbol === 'BHP.AX')).toEqual({ symbol: 'BHP.AX', change: 750, soldOn: null });
  });

  it('counts shares bought more of since from the price paid for them', () => {
    const buy = { symbol: 'BHP.AX', currency: 'AUD', day: '2026-08-01', shares: 40, price: 42 };
    // 60 x (45 - 40) and 40 x (45 - 42).
    expect(whole({ buys: [buy] }).shares.find((share) => share.symbol === 'BHP.AX')?.change).toBe(420);
    // More logged than is held, or bought before the path: the holding is counted whole.
    expect(whole({ buys: [{ ...buy, shares: 140 }] }).moved).toBe(800);
    expect(whole({ buys: [{ ...buy, day: '2026-06-24' }] }).moved).toBe(800);
    // An old purchase the database filled in as US dollars is not the holding's money: its price is not used.
    expect(whole({ buys: [{ ...buy, currency: 'USD' }] }).moved).toBe(800);
  });

  it('counts shares bought since once when more were sold than were bought before', () => {
    // 10 from before, at 120 on the first day. 10 more at 200. 15 sold at 250 off the average, and 5 held at 260.
    const holdings = [held('TST1.AX', { quantity: 5, averagePrice: 150, currentPrice: 260, purchaseDate: '2026-02-02' })];
    const sold = [{ symbol: 'TST1.AX', currency: 'AUD', quantity: 15, boughtPrice: 150, boughtOn: '2026-02-02', soldOn: '2026-10-01', soldPrice: 250, atAverage: true }];
    const buys = [{ symbol: 'TST1.AX', currency: 'AUD', day: '2026-08-03', shares: 10, price: 200 }];
    // 5 x 260 + 15 x 250 now or sold, less 10 x 120 to start with and 10 x 200 put in.
    expect(whole({ holdings, sold, buys, closes: { 'TST1.AX': close(120) } }).moved).toBeCloseTo(1_850, 6);
  });

  it.each([
    ['first price', { closes: { ...base.closes, 'BHP.AX': { dates: ['2026-12-24'], closes: [45] } } }],
    ['closes', { closes: { NVDA: close(90) } }],
    ['price', { holdings: [{ ...BHP, currentPrice: Number.NaN }] }],
    ['buy date', { holdings: [{ ...BHP, purchaseDate: null }] }],
    ['split', { holdings: [{ ...BHP, splitUnclear: true }] }],
    ['cost', { holdings: [{ ...BHP, purchaseDate: '2026-09-01', averagePrice: 0 }] }],
    ['currency rate', { holdings: [{ ...BHP, currency: 'JPY' }] }],
  ])('stops the sum and names the share when it has no %s', (missing, over) => {
    expect(read(over as never)).toEqual({ unread: { symbol: 'BHP.AX', missing } });
  });

  it('leaves out a share Lyra no longer covers, as the total does', () => {
    expect(whole({ holdings: [BHP, { ...NVDA, retired: true, currentPrice: Number.NaN }] }).moved).toBe(500);
  });

  it('is nothing moved with no shares', () => {
    expect(whole({ holdings: [] })).toEqual({ moved: 0, pct: null, shares: [] });
  });

  it('says what is missing in plain words, with a way to put right what the reader can', () => {
    expect(unreadWords({ symbol: 'BHP.AX', missing: 'first price' }, '23 Jun')).toEqual({ headline: 'BHP.AX has no price for 23 Jun.', lines: ['So the reason cannot be worked out today.'] });
    expect(unreadWords({ symbol: 'BHP.AX', missing: 'buy date' }, '23 Jun').link).toEqual({ label: 'Add the date', href: '/holdings' });
  });
});

describe('the whole answer', () => {
  it('adds up to the gap exactly, with what neither part explains as its own line', () => {
    const path = pathNow(goal, TODAY, 87_100)!;
    const why = goalWhy({ goal, path, months: toNovember, shares: whole(), indexes: [], today: TODAY });
    expect(why.rest).toBeCloseTo(5_100 - 2_500 - 800);
    expect((why.added!.said - why.added!.assumed) + (800 - why.pathGrew) + why.rest!).toBeCloseTo(path.gap);
    expect(why.pathGrew).toBeCloseTo(path.pathSince - 3_000);
  });

  it('claims nothing about the rest when a part was not read', () => {
    const path = pathNow(goal, TODAY, 87_100)!;
    expect(goalWhy({ goal, path, months: null, shares: whole(), indexes: [], today: TODAY })).toMatchObject({ added: null, rest: null });
    expect(goalWhy({ goal, path, months: toNovember, shares: { unread: { symbol: 'BHP.AX', missing: 'price' } }, indexes: [], today: TODAY }).rest).toBeNull();
  });
});

describe('the market beside them', () => {
  const at = (...pcts: Array<number | null>) => pcts.map((pct, index) => ({ name: `Index ${index + 1}`, pct }));
  it.each([
    [3.3, at(4.1, 6.2), 'The market rose more than your shares did.'],
    [8.1, at(4.1, 6.2), 'Your shares rose more than the market did.'],
    [-3, at(-1, -2), 'The market fell less than your shares did.'],
    [-1, at(-3, -2), 'Your shares fell less than the market did.'],
    [-1, at(3, 2), 'The market rose while your shares fell.'],
    [1, at(-3, -2), 'Your shares rose while the market fell.'],
    // The two disagree, print the same figure, or one was not read: nothing is said.
    [5, at(4.1, 6.2), null],
    [4.12, at(4.1, 6.2), null],
    [3.3, at(4.1, null), null],
    [null, at(4.1, 6.2), null],
  ])('yours at %s beside %j says %s', (yours, indexes, line) => {
    expect(marketLine(yours, indexes)).toBe(line);
  });

  it('is measured over the same days, and not read without a close at both ends', () => {
    const series = { dates: ['2026-06-24', '2026-12-24'], closes: [8_000, 8_400] };
    expect(indexMove('ASX 200', series, goal.startDate, TODAY).pct).toBeCloseTo(5);
    expect(indexMove('ASX 200', null, goal.startDate, TODAY)).toEqual({ name: 'ASX 200', pct: null });
    // The day its latest figure is from, and whether that day was still trading.
    const last = series.dates.at(-1)!;
    expect(indexMove('ASX 200', series, goal.startDate, TODAY)).toMatchObject({ day: last, open: false });
    expect(indexMove('ASX 200', { ...series, lastDayFinished: false }, goal.startDate, TODAY)).toMatchObject({ day: last, open: true });
    expect(indexMove('ASX 200', { dates: ['2026-12-24'], closes: [8_400] }, goal.startDate, TODAY).pct).toBeNull();
  });

  it('names the months when they are whole, else the day', () => {
    expect(sameSpan('2026-06-23', '2026-12-24')).toBe('The same six months');
    expect(sameSpan('2026-06-23', '2026-07-23')).toBe('The same month');
    expect(sameSpan('2026-06-23', '2026-08-05')).toBe('The market since 23 Jun');
    expect(sameSpan('2025-06-23', '2026-08-05')).toBe('The market since 23 Jun 2025');
  });
});

describe('the bars and the sales', () => {
  it('leaves room to be ahead, and never runs a fill off the end', () => {
    expect(7_000 / barScale([5_000], [7_000])).toBeCloseTo(0.6);
    expect(20_000 / barScale([20_000], [7_000])).toBeLessThan(1);
    expect(barScale([-500], [0])).toBe(1);
  });

  it('looks as far back for a sale as the path goes, and no further than before when not asked', () => {
    const sold = { leftOut: [], parcels: [{ symbol: 'CBA.AX', currency: 'AUD', sharesToday: 5, cost: 300, worth: 450, boughtOn: '2025-01-05', soldOn: '2026-02-10' }] } as unknown as Parameters<typeof colourSales>[0];
    expect(colourSales(sold, TODAY)).toEqual({ lots: [] });
    expect(colourSales(sold, TODAY, '2026-01-01')).toMatchObject({ lots: [{ symbol: 'CBA.AX', soldPrice: 90 }] });
  });
});
