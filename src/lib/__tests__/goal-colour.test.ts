/** The colour in the goal card: the shares held today and their past closes, given to main's rule, and what the card says. */
import { describe, expect, it, vi } from 'vitest';
import { addDays } from '@/lib/goal';
import { BACKWARDS_MEANING } from '@/lib/goal-backwards';
import type { HeldLot } from '@/lib/goal-backwards';
import { SALES_WINDOW_DAYS, SOLD_COUNTED, closeOn, colourNote, colourSales, colourSymbols, figureSince, goalColour, heldLots, salesSince, type CloseSeries } from '@/lib/goal-colour';
import type { SoldLeftOut, SoldParcel, SoldShares } from '@/lib/true-return/sold-shares';
import { goalCardPlan } from '@/lib/goal-now';
import type { SavedGoal } from '@/lib/goal-input';
import type { PortfolioHolding } from '@/types/scanner';

vi.mock('server-only', () => ({}));
// The sales read is given to each test; the real one, and what it reads from, is never reached here.
vi.mock('@/lib/supabase/server', () => ({ createSupabaseServerClient: async () => null }));
vi.mock('@/lib/market/corporate-actions', () => ({ readHoldingActions: async () => ({}) }));
vi.mock('@/lib/retired-symbols', () => ({ isRetired: async () => false }));
const { COLOUR_WAIT_MS, readGoalColour } = await import('@/lib/goal-colour-read');

const TODAY = '2027-06-30';
/** A close for every day of the last 300, by how many days ago the day was. */
const series = (price: (ago: number) => number, days = 300): CloseSeries => {
  const back = Array.from({ length: days + 1 }, (_, i) => days - i);
  return { dates: back.map((ago) => addDays(TODAY, -ago)!), closes: back.map(price) };
};
const flat = () => 100;
/** Level until `days` ago, then falling a fifth of a dollar a day: about 6% a month. */
const fallingFor = (days: number) => (ago: number) => 100 - 0.2 * Math.max(0, days - ago);
const holding = (over: Partial<PortfolioHolding> = {}): PortfolioHolding => ({ symbol: 'TST1.AX', quantity: 100, averagePrice: 90, currentPrice: 100, marketValue: 10_000, currency: 'AUD', purchaseDate: '2025-01-01T00:00:00Z', ...over }) as PortfolioHolding;
const one = (currency: string) => (currency === 'AUD' ? 1 : currency === 'USD' ? 1.5 : null);
const colour = (prices: Record<string, (ago: number) => number>, holdings = [holding()], soldLots: HeldLot[] = []) =>
  goalColour(holdings, Object.fromEntries(Object.entries(prices).map(([symbol, price]) => [symbol, series(price)])), one, TODAY, soldLots);
/** Made-up shares: 100 of TST1.AX bought in 2025 and sold `ago` days ago for what it then closed at. */
const parcel = (ago: number, price: (ago: number) => number, over: Partial<SoldParcel> = {}): SoldParcel =>
  ({ symbol: 'TST1.AX', currency: 'AUD', shares: 100, sharesToday: 100, boughtOn: '2025-01-01', cost: 9_000, soldOn: addDays(TODAY, -ago)!, worth: price(ago) * 100, tax: {}, ...over }) as SoldParcel;
const leftOut = (ago: number | null, over: Partial<SoldLeftOut> = {}): SoldLeftOut => ({ symbol: 'KEST.AX', currency: 'AUD', soldOn: ago === null ? null : addDays(TODAY, -ago)!, shares: 50, reason: 'record', ...over });
const sold = (parcels: SoldParcel[] = [], left: SoldLeftOut[] = []): SoldShares => ({ parcels, leftOut: left, kept: {} });

describe('the close on a day', () => {
  const weekdays: CloseSeries = { dates: ['2027-06-24', '2027-06-25', '2027-06-28'], closes: [10, 11, 12] };
  it('is the last close at or before it, so a weekend reads Friday’s', () => {
    expect(closeOn(weekdays, '2027-06-25')).toBe(11);
    expect(closeOn(weekdays, '2027-06-27')).toBe(11);
    expect(closeOn(weekdays, '2027-06-30')).toBe(12);
  });
  it('is none before the first close, more than a week after the last, or with no series', () => {
    expect(closeOn(weekdays, '2027-06-23')).toBeNull();
    expect(closeOn(weekdays, '2027-07-06')).toBeNull();
    expect(closeOn(null, '2027-06-25')).toBeNull();
    expect(closeOn({ dates: ['2027-06-25'], closes: [0] }, '2027-06-25')).toBeNull();
  });
});

describe('what goes into the colour', () => {
  it('is the shares held today, from the day each was bought, at the average price paid', () => {
    expect(heldLots([holding(), holding({ symbol: 'TST2', currency: 'USD', quantity: 5, averagePrice: 40, purchaseDate: null })])).toEqual([
      { symbol: 'TST1.AX', currency: 'AUD', quantity: 100, boughtPrice: 90, boughtOn: '2025-01-01' },
      { symbol: 'TST2', currency: 'USD', quantity: 5, boughtPrice: 40, boughtOn: null },
    ]);
  });
  it('leaves out a share Lyra no longer covers and one with none held, and asks for each ticker once', () => {
    const book = [holding(), holding({ purchaseDate: '2026-03-01' }), holding({ symbol: 'GONE', retired: true }), holding({ symbol: 'NIL', quantity: 0 })];
    expect(colourSymbols(book)).toEqual(['TST1.AX']);
    expect(heldLots(book).map((lot) => lot.symbol)).toEqual(['TST1.AX', 'TST1.AX']);
  });
});

describe('the colour for a book', () => {
  it('is none when shares are level, when nothing is held, and for a fall that has not lasted', () => {
    expect(colour({ 'TST1.AX': flat })).toEqual({ state: 'neutral' });
    expect(colour({}, [])).toEqual({ state: 'neutral' });
    expect(colour({ 'TST1.AX': fallingFor(8) })).toEqual({ state: 'neutral' });
  });

  it('is amber after more than a month going backwards, and red after three months of it', () => {
    expect(colour({ 'TST1.AX': fallingFor(20) })).toMatchObject({ state: 'amber', reasons: [{ symbol: 'TST1.AX', currency: 'AUD' }] });
    expect(colour({ 'TST1.AX': fallingFor(120) })).toMatchObject({ state: 'red' });
  });

  it('names the share and what is missing when it cannot tell, and gives no colour', () => {
    expect(colour({ 'TST1.AX': fallingFor(20) }, [holding({ purchaseDate: null })])).toEqual({ state: 'unreadable', symbol: 'TST1.AX', missing: 'buy date' });
    expect(colour({}, [holding()])).toEqual({ state: 'unreadable', symbol: 'TST1.AX', missing: 'price' });
    expect(colour({ 'TST1.AX': fallingFor(20) }, [holding({ currency: 'NZD' })])).toEqual({ state: 'unreadable', symbol: 'TST1.AX', missing: 'currency rate' });
    expect(colour({ 'TST1.AX': fallingFor(20) }, [holding({ splitUnclear: true })])).toEqual({ state: 'unreadable', symbol: 'TST1.AX', missing: 'split' });
    expect(colour({ 'TST1.AX': fallingFor(20) }, [holding({ splitCheck: 'pending' })])).toMatchObject({ state: 'unreadable', missing: 'split' });
  });

  it('says no price paid is saved, not that a price could not be read, for a share bought in the past months with none', () => {
    const recent = addDays(TODAY, -40)!;
    expect(colour({ 'TST1.AX': fallingFor(20) }, [holding({ averagePrice: 0, purchaseDate: `${recent}T00:00:00Z` })])).toEqual({ state: 'unreadable', symbol: 'TST1.AX', missing: 'cost' });
    // Nothing paid saved and no closes either: still true, and it is the one the reader can fix.
    expect(colour({}, [holding({ averagePrice: 0, purchaseDate: `${recent}T00:00:00Z` })])).toMatchObject({ state: 'unreadable', missing: 'cost' });
    // Bought long ago, what was paid is never used: the closes alone give the colour.
    expect(colour({ 'TST1.AX': fallingFor(20) }, [holding({ averagePrice: 0 })])).toMatchObject({ state: 'amber' });
  });
});

describe('shares sold in the past months', () => {
  const kept = holding({ symbol: 'TST2', currency: 'USD' });

  it('a share that fell for three months and was then sold keeps the card red: it does not go blank because it was sold', () => {
    const fall = fallingFor(120);
    const sales = colourSales(sold([parcel(10, fall)]), TODAY);
    expect(sales).toEqual({ lots: [{ symbol: 'TST1.AX', currency: 'AUD', quantity: 100, boughtPrice: 90, boughtOn: '2025-01-01', soldOn: addDays(TODAY, -10), soldPrice: fall(10) }] });
    // Held today: one level share. On that alone there is no colour.
    expect(colour({ TST2: flat }, [kept])).toEqual({ state: 'neutral' });
    // With the sale read, the months it fell in still count, up to the day it was sold and at what it went for.
    expect(colour({ TST2: flat, 'TST1.AX': fall }, [kept], 'lots' in sales ? sales.lots : [])).toMatchObject({ state: 'red', withSold: true, reasons: [{ symbol: 'TST1.AX', currency: 'AUD' }] });
    // A sale from before the months the figure covers is not in it.
    const older = colour({ TST2: flat, 'TST1.AX': fallingFor(20), 'OLD.AX': flat }, [holding(), kept], [{ symbol: 'OLD.AX', currency: 'AUD', quantity: 10, boughtPrice: 100, boughtOn: '2025-01-01', soldOn: addDays(TODAY, -100)!, soldPrice: 100 }]);
    expect(older).toMatchObject({ state: 'amber' });
    expect(older).not.toHaveProperty('withSold');
  });

  it('takes that sold share through to the card’s words: never the shares held today, which are level', () => {
    const fall = fallingFor(120);
    const sales = colourSales(sold([parcel(10, fall)]), TODAY);
    const note = colourNote(colour({ TST2: flat, 'TST1.AX': fall }, [kept], 'lots' in sales ? sales.lots : []))!;
    expect(note.kind).toBe('trouble');
    expect(note.headline).toMatch(/^Your shares, with what you sold, have fallen \d+\.\d% in a month$/);
    expect(note.lines[0]).toBe('Your shares, with what you sold, fell more than 1% for the third month in a row.');
    expect(note.lines.some((line) => line.startsWith('TST1.AX took off A$'))).toBe(true);
    expect(JSON.stringify([note.headline, note.lines])).not.toContain('you hold today');
  });

  it('counts a sale as in the red figure from where the rule’s three months start, at a short month’s end too', () => {
    // 30 April: two months back is 28 February, and one more is 28 January. A sale on 29 or 30 January is in the figure.
    expect(figureSince('red', '2027-04-30')).toBe('2027-01-28');
    expect(figureSince('red', '2027-08-31')).toBe('2027-05-30');
    expect(figureSince('red', '2027-06-30')).toBe('2027-03-30');
    expect(figureSince('amber', '2027-04-30')).toBe('2027-03-30');
  });

  it('a rising share that was sold does not turn the card red in months the reader’s shares rose', () => {
    const falling = holding({ symbol: 'TST2', currency: 'USD' });
    const rising = (ago: number) => 100 + 2 * Math.max(0, 120 - ago);
    // On the share still held alone, three months of falls: red.
    expect(colour({ TST2: fallingFor(120) }, [falling])).toMatchObject({ state: 'red' });
    expect(colour({ TST2: fallingFor(120) }, [falling])).not.toHaveProperty('withSold');
    // With the sale read, the sold share's rise counts up to the day it was sold: the reader's shares rose, so no colour.
    const sales = colourSales(sold([parcel(10, rising)]), TODAY);
    expect(colour({ TST2: fallingFor(120), 'TST1.AX': rising }, [falling], 'lots' in sales ? sales.lots : [])).toEqual({ state: 'neutral' });
  });

  it('counts a sold share in today’s shares after a split since', () => {
    // 100 shares when sold, 1,000 after a 10-for-1 since: the closes are in today’s shares, so the lot is too.
    expect(colourSales(sold([parcel(10, () => 80, { sharesToday: 1_000 })]), TODAY)).toMatchObject({ lots: [{ quantity: 1_000, boughtPrice: 9, soldPrice: 8 }] });
  });

  it('a sale in that time that cannot be counted means no colour and no fall sentence, and names the share', () => {
    expect(colourSales(sold([parcel(10, fallingFor(120))], [leftOut(10)]), TODAY)).toEqual({ unread: 'KEST.AX' });
    // A sale with no day is not known to be outside that time.
    expect(colourSales(sold([], [leftOut(null, { reason: 'day' })]), TODAY)).toEqual({ unread: 'KEST.AX' });
    // Nothing paid, or nothing left to count: not a sale the rule can read.
    expect(colourSales(sold([parcel(10, flat, { cost: 0 })]), TODAY)).toEqual({ unread: 'TST1.AX' });
    expect(colourSales(sold([parcel(10, flat, { sharesToday: 0 })]), TODAY)).toEqual({ unread: 'TST1.AX' });
    const note = colourNote({ state: 'unreadable', symbol: 'KEST.AX', missing: 'sale' })!;
    expect(note).toEqual({ kind: 'info', headline: 'Lyra cannot tell if your shares went backwards', lines: ['KEST.AX was sold in the past months, and Lyra cannot count that sale.'] });
    expect(JSON.stringify(note)).not.toMatch(/fell|took off/);
  });

  it('leaves out a sale from before that time, counted or not', () => {
    expect(salesSince(TODAY)).toBe(addDays(TODAY, -SALES_WINDOW_DAYS));
    expect(colourSales(sold([parcel(SALES_WINDOW_DAYS, flat)], [leftOut(SALES_WINDOW_DAYS + 30)]), TODAY)).toEqual({ lots: [] });
    expect(colourSales(sold([parcel(SALES_WINDOW_DAYS - 1, flat)]), TODAY)).toMatchObject({ lots: [{ symbol: 'TST1.AX' }] });
  });

  it('names a sold share whose closes could not be read, and gives no colour', () => {
    const sales = colourSales(sold([parcel(10, fallingFor(120))]), TODAY);
    expect(colour({ TST2: flat }, [kept], 'lots' in sales ? sales.lots : [])).toEqual({ state: 'unreadable', symbol: 'TST1.AX', missing: 'price' });
  });
});

describe('what the card says', () => {
  it('says nothing when the shares are not going backwards', () => {
    expect(colourNote({ state: 'neutral' })).toBeNull();
  });

  it('amber: how far the month fell, the shares that took the most off in their own currency, and what amber means', () => {
    const note = colourNote({ state: 'amber', changePct: -3.14, reasons: [{ symbol: 'NVDA', currency: 'USD', change: -820 }, { symbol: 'BHP.AX', currency: 'AUD', change: -960.4 }] })!;
    expect(note).toEqual({
      kind: 'caution',
      headline: 'The shares you hold today have fallen 3.1% in a month',
      lines: ['NVDA took off US$820.', 'BHP.AX took off A$960.'],
      meaning: { label: 'What amber means', lines: [...BACKWARDS_MEANING.amber, BACKWARDS_MEANING.counted, ...SOLD_COUNTED] },
    });
  });

  it('says whose fall it is, truly: the shares held today, or with what was sold when a sale is in the figure', () => {
    const reasons = [{ symbol: 'NVDA', currency: 'USD', change: -820 }];
    expect(colourNote({ state: 'amber', changePct: -3.1, reasons })!.headline).toBe('The shares you hold today have fallen 3.1% in a month');
    expect(colourNote({ state: 'amber', changePct: -3.1, reasons, withSold: true })!.headline).toBe('Your shares, with what you sold, have fallen 3.1% in a month');
    expect(colourNote({ state: 'red', changePct: -4.6, reasons })!.lines[0]).toBe('The shares you hold today fell more than 1% for the third month in a row.');
    const sold = colourNote({ state: 'red', changePct: -4.6, reasons, withSold: true })!;
    expect([sold.headline, sold.lines[0]]).toEqual(['Your shares, with what you sold, have fallen 4.6% in a month', 'Your shares, with what you sold, fell more than 1% for the third month in a row.']);
    expect(JSON.stringify(sold)).not.toContain('you hold today');
    // A fall that rounds to nothing is never said as 0.0%.
    expect(colourNote({ state: 'amber', changePct: -0.04, reasons })!.headline).toBe('The shares you hold today have fallen less than 0.1% in a month');
  });

  it('leaves out a share that took off less than one whole unit, which would read as nothing', () => {
    expect(colourNote({ state: 'amber', changePct: -1.4, reasons: [{ symbol: 'NVDA', currency: 'USD', change: -820 }, { symbol: 'BHP.AX', currency: 'AUD', change: -0.3 }] })!.lines).toEqual(['NVDA took off US$820.']);
  });

  it('red: says whose fall it is and that it is the third month in a row, first', () => {
    const note = colourNote({ state: 'red', changePct: -4.6, reasons: [{ symbol: 'NVDA', currency: 'USD', change: -1450 }] })!;
    expect(note).toMatchObject({ kind: 'trouble', headline: 'The shares you hold today have fallen 4.6% in a month', lines: ['The shares you hold today fell more than 1% for the third month in a row.', 'NVDA took off US$1,450.'], meaning: { label: 'What red means', lines: [...BACKWARDS_MEANING.red, BACKWARDS_MEANING.counted, ...SOLD_COUNTED] } });
  });

  it('cannot tell: names the share, and offers the one thing the reader can add', () => {
    expect(colourNote({ state: 'unreadable', symbol: 'BHP.AX', missing: 'buy date' })).toEqual({ kind: 'info', headline: 'Lyra cannot tell if your shares went backwards', lines: ['BHP.AX has no buy date.'], link: { label: 'Add the date', href: '/holdings' } });
    expect(colourNote({ state: 'unreadable', symbol: 'BHP.AX', missing: 'cost' })).toEqual({ kind: 'info', headline: 'Lyra cannot tell if your shares went backwards', lines: ['BHP.AX has no price paid saved.'], link: { label: 'Add the price', href: '/holdings' } });
    // True when one read failed that minute, and when there is none to read.
    expect(colourNote({ state: 'unreadable', symbol: 'BHP.AX', missing: 'price' })!.lines).toEqual(['BHP.AX has no price Lyra could read.']);
    for (const missing of ['price', 'currency rate', 'split', 'sale'] as const) {
      const note = colourNote({ state: 'unreadable', symbol: 'BHP.AX', missing })!;
      expect(note.lines[0]).toMatch(/^BHP\.AX .+\.$/);
      expect(note).not.toHaveProperty('link');
    }
  });

  it('never says what to do, and never what will happen', () => {
    const said = JSON.stringify([colourNote({ state: 'amber', changePct: -3, reasons: [] }), colourNote({ state: 'red', changePct: -5, reasons: [] })]);
    expect(said).not.toMatch(/sell|buy more|should|will |expect/i);
  });
});

describe('the goal card', () => {
  const goal: SavedGoal = { kind: 'amount', targetValue: 250_000, targetDate: '2034-06-30', startAmount: 82_000, startDate: '2026-06-23', monthlyAddition: 500, additionDay: 23, currency: 'AUD' };
  const at = { saved: { state: 'saved' as const, goal }, live: true, baseCurrency: 'AUD', bookCurrency: 'AUD', equity: 60_000, note: null, uncounted: false, today: '2026-12-24' };

  it('gives being behind the path no colour', () => {
    const behind = goalCardPlan({ ...at, colour: { state: 'neutral' } })!;
    expect(behind).toMatchObject({ state: 'saved', colour: null });
    expect(JSON.stringify(behind)).toContain('behind');
    expect(goalCardPlan(at)).not.toHaveProperty('colour');
    expect(goalCardPlan({ ...at, colour: null })).not.toHaveProperty('colour');
  });

  it('carries amber whether the reader is ahead of the path or behind it', () => {
    const amber = { state: 'amber' as const, changePct: -3.1, reasons: [] };
    expect(goalCardPlan({ ...at, colour: amber })).toMatchObject({ colour: { kind: 'caution' } });
    expect(goalCardPlan({ ...at, equity: 200_000, colour: amber })).toMatchObject({ colour: { kind: 'caution' } });
  });
});

describe('the read before Home is drawn', () => {
  const asked: string[] = [];
  const reads = (prices: Record<string, (ago: number) => number>) => async (symbol: string) => {
    asked.push(symbol);
    return prices[symbol] ? { ...series(prices[symbol]), lastDayFinished: true } : null;
  };
  const input = { holdings: [holding(), holding({ symbol: 'TST2', currency: 'USD' })], fx: { usdPer: { AUD: 0.65 } } as never, baseCurrency: 'AUD', today: TODAY };
  const noSales = async () => sold();

  it('asks for a year of closes by ticker alone, once a share, and gives the colour', async () => {
    asked.length = 0;
    expect(await readGoalColour(input, { read: reads({ 'TST1.AX': fallingFor(20), TST2: flat }), readSales: noSales })).toMatchObject({ state: 'amber', reasons: [{ symbol: 'TST1.AX' }] });
    expect(asked).toEqual(['TST1.AX', 'TST2']);
  });

  it('asks for nothing with no shares held', async () => {
    asked.length = 0;
    expect(await readGoalColour({ ...input, holdings: [] }, { read: reads({}), readSales: noSales })).toEqual({ state: 'neutral' });
    expect(asked).toEqual([]);
  });

  it('gives no colour on this visit when one share’s closes failed to load, and tells no share it has no price', async () => {
    expect(await readGoalColour(input, { read: reads({ 'TST1.AX': fallingFor(20) }), readSales: noSales })).toBeNull();
    const throws = async (symbol: string) => {
      if (symbol === 'TST2') throw new Error('busy');
      return { ...series(fallingFor(20)), lastDayFinished: true };
    };
    expect(await readGoalColour(input, { read: throws as never, readSales: noSales })).toBeNull();
  });

  it('names the share whose closes were read and do not cover the days', async () => {
    // TST2's closes stop 40 days ago: read, and too old to stand for today.
    const old = async (symbol: string) => {
      const got = { ...series(symbol === 'TST2' ? flat : fallingFor(20)), lastDayFinished: true };
      return symbol === 'TST2' ? { ...got, dates: got.dates.slice(0, -40), closes: got.closes.slice(0, -40) } : got;
    };
    expect(await readGoalColour(input, { read: old as never, readSales: noSales })).toEqual({ state: 'unreadable', symbol: 'TST2', missing: 'price' });
  });

  it('through the whole read: a rising share that was sold does not make a red card', async () => {
    // Held: AAA.AX, 100 shares, falling 0.2 a day for 120 days. Sold 3 days ago: WIN.AX, 1,000 shares, rising 0.4 a day.
    const win = (ago: number) => 160 - 0.4 * ago;
    const own = { holdings: [holding({ symbol: 'AAA.AX' })], fx: { usdPer: { AUD: 0.65 } } as never, baseCurrency: 'AUD', today: TODAY };
    const read = reads({ 'AAA.AX': fallingFor(120), 'WIN.AX': win });
    expect(await readGoalColour(own, { read, readSales: noSales })).toMatchObject({ state: 'red' });
    const withSale = async () => sold([parcel(3, win, { symbol: 'WIN.AX', shares: 1_000, sharesToday: 1_000, cost: 100_000, worth: win(3) * 1_000 })]);
    expect(await readGoalColour(own, { read, readSales: withSale })).toEqual({ state: 'neutral' });
  });

  it('waits for the day’s rate and the reader’s currency only once the closes are asked for', async () => {
    const later = { ...input, fx: Promise.resolve(input.fx), baseCurrency: Promise.resolve('AUD') };
    expect(await readGoalColour(later, { read: reads({ 'TST1.AX': fallingFor(20), TST2: flat }), readSales: noSales })).toMatchObject({ state: 'amber' });
    // A rate that could not be read is no rate: the share in another currency is named.
    expect(await readGoalColour({ ...input, fx: Promise.reject(new Error('down')) }, { read: reads({ 'TST1.AX': fallingFor(20), TST2: flat }), readSales: noSales })).toEqual({ state: 'unreadable', symbol: 'TST2', missing: 'currency rate' });
  });

  it('gives up without a colour when the closes are slow or the read throws, so Home is not held', async () => {
    const never = () => new Promise<null>(() => {});
    expect(await readGoalColour(input, { read: never as never, readSales: noSales, waitMs: 20 })).toBeNull();
    expect(await readGoalColour(input, { read: reads({}), readSales: never as never, waitMs: 20 })).toBeNull();
    expect(await readGoalColour({ ...input, holdings: null as never }, { read: reads({}), readSales: noSales })).toBeNull();
    // One and a half seconds, and no longer.
    expect(COLOUR_WAIT_MS).toBe(1_500);
  });

  it('reads the sales first: a share sold in that time is priced too, and its fall still counts', async () => {
    asked.length = 0;
    const fall = fallingFor(120);
    const only = { ...input, holdings: [holding({ symbol: 'TST2', currency: 'USD' })] };
    expect(await readGoalColour(only, { read: reads({ TST2: flat }), readSales: noSales })).toEqual({ state: 'neutral' });
    asked.length = 0;
    expect(await readGoalColour(only, { read: reads({ TST2: flat, 'TST1.AX': fall }), readSales: async () => sold([parcel(10, fall)]) })).toMatchObject({ state: 'red', reasons: [{ symbol: 'TST1.AX' }] });
    expect(asked).toEqual(['TST2', 'TST1.AX']);
  });

  it('reads the purchases beside a sale at an average, so shares sold and bought back are not there twice', async () => {
    const fall = fallingFor(40);
    const own = { ...input, holdings: [holding()] };
    const read = reads({ 'TST1.AX': fall });
    const asks: string[] = [];
    // 100 sold ten days ago at 94, and 100 bought back five days ago at 93.
    const back = { symbol: 'TST1.AX', currency: 'AUD', day: addDays(TODAY, -5)!, shares: 100, price: 93 };
    const readBuys = async (since: string) => (asks.push(since), [back]);
    const readSales = async () => sold([parcel(10, fall, { atAverage: true })]);
    const found = await readGoalColour(own, { read, readSales, readBuys });
    // From 98.2 a month ago: 100 x (94 - 98.2), then 100 x (92 - 93), on 9,820 and 9,300. It is 520 lost on 19,120.
    expect(found).toMatchObject({ state: 'amber', withSold: true });
    expect((found as { changePct: number }).changePct).toBeCloseTo((-520 / 19_120) * 100, 6);
    expect(asks).toEqual([salesSince(TODAY)]);
    // The same purchase logged as 10 at 930, before a 10-for-1 split two days ago, is the same 100 at 93.
    const split = { 'TST1.AX': { splits: [{ date: addDays(TODAY, -2)!, factor: 10, label: '10-for-1' }], closes: { [back.day]: 93 } } };
    expect(await readGoalColour(own, { read, readSales: async () => ({ ...(await readSales()), splits: split }), readBuys: async () => [{ ...back, shares: 10, price: 930 }] })).toEqual(found);
    // Purchases that could not be read are never none.
    expect(await readGoalColour(own, { read, readSales, readBuys: async () => null })).toBeNull();
    // With no such sale nothing more is asked for.
    await readGoalColour(own, { read, readSales: async () => sold([parcel(10, fall)]), readBuys });
    await readGoalColour(own, { read, readSales: noSales, readBuys });
    expect(asks).toHaveLength(1);
  });

  it('gives no colour and asks for no closes when a sale in that time cannot be counted, or the sales could not be read', async () => {
    asked.length = 0;
    const falling = reads({ 'TST1.AX': fallingFor(120), TST2: flat });
    expect(await readGoalColour(input, { read: falling, readSales: async () => sold([], [leftOut(10)]) })).toEqual({ state: 'unreadable', symbol: 'KEST.AX', missing: 'sale' });
    expect(await readGoalColour(input, { read: falling, readSales: async () => null })).toBeNull();
    expect(asked).toEqual([]);
    // The same book with the sale from before that time is red, as it is with no sale.
    expect(await readGoalColour(input, { read: falling, readSales: async () => sold([], [leftOut(SALES_WINDOW_DAYS + 5)]) })).toMatchObject({ state: 'red' });
  });
});
