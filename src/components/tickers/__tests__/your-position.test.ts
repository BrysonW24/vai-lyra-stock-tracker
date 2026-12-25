/**
 * "Your position" on the stock page (ticker-v3.html, frame 1f). A made-up company, NWR: 40 shares bought at
 * US$68.95, now US$84.10, as the drawing has it. Days are fixed strings and no clock is read.
 */
import { describe, expect, it } from 'vitest';
import { yourPosition } from '@/components/tickers/your-position';
import { demoDashboardData } from '@/lib/demo-data';
import { NO_COST } from '@/lib/portfolio-totals';
import type { PortfolioHolding } from '@/types/scanner';

const lot = (over: Partial<PortfolioHolding> = {}): PortfolioHolding => {
  const quantity = over.quantity ?? 40;
  const averagePrice = over.averagePrice ?? 68.95;
  const currentPrice = over.currentPrice ?? 84.1;
  const cost = averagePrice * quantity;
  return {
    ...demoDashboardData.portfolio[0]!,
    id: 'lot-1', symbol: 'NWR', currency: 'USD', quantity, averagePrice, currentPrice,
    marketValue: currentPrice * quantity,
    unrealisedPnl: currentPrice * quantity - cost,
    unrealisedPnlPercent: cost > 0 ? ((currentPrice * quantity) / cost - 1) * 100 : 0,
    splitCheck: undefined, splitNote: undefined, splitUnclear: undefined, retired: undefined, brokerageFee: null,
    purchaseDate: '2026-12-01',
    ...over,
  };
};

/** The row the price card draws: US$84.10, up US$1.49 on a session still open on Wed 23 Dec. */
const signal = { symbol: 'NWR', close: 84.1, priceChange1d: (84.1 / 82.61 - 1) * 100, sample: false, priceDay: '2026-12-23', priceFinal: false, lastUpdated: '2026-12-23T15:41:00Z' };
/** Daily closes from the purchase day on, the last one today's. */
const closes = { dates: ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-22', '2026-12-23'], closes: [68.95, 70, 66, 82.61, 84.1], lastDayFinished: true };

describe('the drawn position', () => {
  it('reads as the drawing: the value, the shares, the gain since bought and today in money', () => {
    const position = yourPosition([lot()], 'NWR', { signal })!;
    expect(position.value).toBe('US$3,364');
    expect(position.shares).toBe('40 shares');
    expect(position.sinceBought).toEqual({ text: '+22%', tone: 'up' });
    expect(position.noGain).toBeNull();
    expect(position.today).toEqual({ label: 'Today', text: '+US$59.60', tone: 'up' });
    expect(position.notes).toEqual([]);
  });

  it('names the day once the session has closed, as the price card does', () => {
    // A day goes by its weekday for a week and by its date after that, so this is read the next morning in Sydney.
    const now = new Date('2026-12-23T22:00:00Z');
    expect(yourPosition([lot()], 'NWR', { signal: { ...signal, priceFinal: true }, now })!.today!.label).toBe('On Wednesday');
  });

  it('a fall is a minus in money and in percent', () => {
    const down = yourPosition([lot({ currentPrice: 60 })], 'NWR', { signal: { ...signal, close: 60, priceChange1d: -2 } })!;
    expect(down.sinceBought).toEqual({ text: '-13%', tone: 'down' });
    expect(down.today!.text).toMatch(/^-US\$\d/);
    expect(down.today!.tone).toBe('down');
  });

  it('a small change keeps one decimal', () => {
    expect(yourPosition([lot({ currentPrice: 71.57 })], 'NWR')!.sinceBought!.text).toBe('+3.8%');
  });

  it('reads this name only, whatever case the address gave, and null when none of it is held', () => {
    const book = [lot(), lot({ id: 'other', symbol: 'KSL', quantity: 5 })];
    expect(yourPosition(book, 'nwr')!.shares).toBe('40 shares');
    expect(yourPosition(book, 'HGD.AX')).toBeNull();
    expect(yourPosition([], 'NWR')).toBeNull();
  });

  it('an Australian name carries its own dollar sign', () => {
    const position = yourPosition([lot({ symbol: 'HGD.AX', currency: 'AUD', quantity: 100, averagePrice: 2, currentPrice: 2.5 })], 'HGD.AX')!;
    expect(position.value).toBe('A$250');
    expect(position.shares).toBe('100 shares');
  });
});

describe('several lots of one name', () => {
  const two = [lot({ id: 'a', quantity: 30, averagePrice: 60 }), lot({ id: 'b', quantity: 10, averagePrice: 80 })];

  it('adds the value and the shares, and measures the gain over what was paid for all of them', () => {
    const position = yourPosition(two, 'NWR', { signal })!;
    expect(position.value).toBe('US$3,364');
    expect(position.shares).toBe('40 shares in 2 lots');
    // Paid 30 x 60 + 10 x 80 = 2,600; worth 3,364.
    expect(position.sinceBought).toEqual({ text: '+29%', tone: 'up' });
    expect(position.today!.text).toBe('+US$59.60');
  });

  it('writes one share and a part share as they are', () => {
    expect(yourPosition([lot({ quantity: 1 })], 'NWR')!.shares).toBe('1 share');
    expect(yourPosition([lot({ quantity: 0.5 })], 'NWR')!.shares).toBe('0.5 shares');
  });
});

describe('a figure Portfolio holds back is held back here', () => {
  it('no cost saved: the value shows, the gain does not, in Portfolio\'s own words', () => {
    const position = yourPosition([lot({ averagePrice: 0 })], 'NWR', { signal, closes })!;
    expect(position.value).toBe('US$3,364');
    expect(position.sinceBought).toBeNull();
    expect(position.noGain).toBe(NO_COST);
    expect(position.line).toBeNull();
    expect(position.notes.join(' ')).toContain('no cost saved');
  });

  it('splits still being read: no count, no value, no gain and no day\'s money', () => {
    const position = yourPosition([lot({ splitCheck: 'pending' })], 'NWR', { signal, closes })!;
    expect(position).toMatchObject({ value: null, shares: null, sinceBought: null, noGain: 'Checking splits', line: null, today: null });
    expect(position.notes.join(' ')).toContain('Checking share splits for NWR.');
  });

  it('a count that cannot be told across a split: nothing is printed, and the note says why', () => {
    const position = yourPosition([lot({ splitUnclear: true, marketValue: Number.NaN, unrealisedPnl: Number.NaN, unrealisedPnlPercent: Number.NaN })], 'NWR', { signal })!;
    expect(position).toMatchObject({ value: null, shares: null, sinceBought: null, today: null });
    expect(position.notes.join(' ')).toContain('Share count unclear after a split for NWR');
  });

  // lyra-reader-1, 24 Dec: the one split doubt an account's holding carries. 40 shares saved at 100, now 10 after
  // a 10 for 1 split that was not read: a "-90%" and a day's money on 40 shares would both be wrong.
  it('splits that could not be read: the value stays under its caution, with no gain and no day\'s money', () => {
    const position = yourPosition([lot({ splitCheck: 'failed', averagePrice: 100, currentPrice: 10 })], 'NWR', { signal: { ...signal, close: 10 }, closes })!;
    expect(position.value).toBe('US$400');
    expect(position.shares).toBe('40 shares');
    expect(position.sinceBought).toBeNull();
    expect(position.noGain).toBe('Share count unclear');
    expect(position.line).toBeNull();
    expect(position.today).toBeNull();
    expect(position.notes.join(' ')).toContain('Share splits could not be read for NWR');
  });

  it('says why the gain is missing in Portfolio\'s order: no cost first, then the check, then the count', () => {
    expect(yourPosition([lot({ averagePrice: 0, splitCheck: 'failed' })], 'NWR')!.noGain).toBe(NO_COST);
    expect(yourPosition([lot({ splitCheck: 'pending' })], 'NWR')!.noGain).toBe('Checking splits');
    expect(yourPosition([lot({ id: 'a' }), lot({ id: 'b', splitCheck: 'failed' })], 'NWR')!.noGain).toBe('Share count unclear');
  });

  it('a lot with no price has no value and no gain', () => {
    const position = yourPosition([lot({ marketValue: Number.NaN, unrealisedPnl: Number.NaN, unrealisedPnlPercent: Number.NaN })], 'NWR')!;
    expect(position.value).toBeNull();
    expect(position.sinceBought).toBeNull();
    expect(position.shares).toBe('40 shares');
    expect(position.notes.join(' ')).toContain('not priced: NWR');
  });
});

describe('today is left out when the price has no day change', () => {
  it('a stored scan row carries no day change, so there is no row, never a zero', () => {
    expect(yourPosition([lot()], 'NWR', { signal: { ...signal, priceChange1d: Number.NaN } })!.today).toBeNull();
  });

  it('a sample row and a page with no row have none either', () => {
    expect(yourPosition([lot()], 'NWR', { signal: { ...signal, sample: true } })!.today).toBeNull();
    expect(yourPosition([lot()], 'NWR')!.today).toBeNull();
    expect(yourPosition([lot()], 'NWR', { signal: null })!.today).toBeNull();
  });
});

describe('the line since bought', () => {
  it('starts at what was paid, runs a point a day and ends on the gain', () => {
    const line = yourPosition([lot()], 'NWR', { signal, closes })!.line!;
    expect(line[0]).toBe(0);
    expect(line).toHaveLength(closes.dates.length + 1);
    expect(line.at(-1)).toBeCloseTo((84.1 / 68.95 - 1) * 100, 5);
  });

  // lyra-reader-1, 24 Dec: the first close is rarely the price paid, and the small line takes its colour and its
  // dashed level from its first point. Each case below drew a line that contradicted the figure beside it.
  const days = ['2026-12-01', '2026-12-02', '2026-12-22', '2026-12-23'];
  const run = (first: number, last: number) => ({ dates: days, closes: [first, (first + last) / 2, last, last], lastDayFinished: true });
  const rises = (line: (number | null)[]) => (line.at(-1) as number) >= (line[0] as number);

  it('paid 100, first close 90, now 95: the figure is down and so is the line', () => {
    const position = yourPosition([lot({ averagePrice: 100, currentPrice: 95 })], 'NWR', { closes: run(90, 95) })!;
    expect(position.sinceBought).toEqual({ text: '-5.0%', tone: 'down' });
    expect(position.line![0]).toBe(0);
    expect(rises(position.line!)).toBe(false);
  });

  it('paid 90, first close 100, now 95: the figure is up and so is the line', () => {
    const position = yourPosition([lot({ averagePrice: 90, currentPrice: 95 })], 'NWR', { closes: run(100, 95) })!;
    expect(position.sinceBought).toEqual({ text: '+5.6%', tone: 'up' });
    expect(rises(position.line!)).toBe(true);
  });

  it('two lots, 10 at 50 then 30 at 100, now 80: down on what was paid for all of them, and so is the line', () => {
    const two = [lot({ id: 'a', quantity: 10, averagePrice: 50, currentPrice: 80 }), lot({ id: 'b', quantity: 30, averagePrice: 100, currentPrice: 80, purchaseDate: '2026-12-02' })];
    const position = yourPosition(two, 'NWR', { closes: run(50, 80) })!;
    expect(position.sinceBought).toEqual({ text: '-8.6%', tone: 'down' });
    expect(position.line![0]).toBe(0);
    expect(rises(position.line!)).toBe(false);
  });

  it('a last close on the other side of the price paid from the live price: no line, so nothing contradicts the figure', () => {
    // Paid 100. The last close read is 98, and the live price is 101.
    const position = yourPosition([lot({ averagePrice: 100, currentPrice: 101 })], 'NWR', { closes: run(99, 98) })!;
    expect(position.sinceBought).toEqual({ text: '+1.0%', tone: 'up' });
    expect(position.line).toBeNull();
  });

  it('is not drawn without closes, or without a purchase day to start it on', () => {
    expect(yourPosition([lot()], 'NWR', { signal })!.line).toBeNull();
    expect(yourPosition([lot({ purchaseDate: null })], 'NWR', { signal, closes })!.line).toBeNull();
  });
});
