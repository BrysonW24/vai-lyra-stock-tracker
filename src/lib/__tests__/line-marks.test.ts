/** The marks on Portfolio's one line and the "On your line" list (portfolio-v3.html, frames 1 and 1a). */
import { describe, expect, it } from 'vitest';
import { onYourLine } from '@/lib/line-marks';
import type { ActionsBySymbol } from '@/lib/request-holding-actions';
import type { SavedSale } from '@/lib/true-return/saved-sales';
import type { PortfolioHolding } from '@/types/scanner';

// Eleven weekdays, so one place is a tenth of the line. 5 and 6 December are a weekend.
const dates = ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-14', '2026-12-15'];
const line = { dates, own: dates.map((_, place): number | null => place) };
const held = (patch: Partial<PortfolioHolding>): PortfolioHolding =>
  ({ symbol: 'TSTA', quantity: 20, averagePrice: 141.2, marketValue: 3000, currency: 'USD', purchaseDate: '2026-12-01', ...patch }) as PortfolioHolding;
const sale = (patch: Partial<SavedSale>): SavedSale => ({ id: 's1', symbol: 'TSTB', currency: 'USD', shares: 10, price: 262.4, brokerage: null, soldOn: '2026-12-15', savedAt: '2026-12-16T00:00:00Z', broker: null, ...patch });
const paying = (symbol: string, dividends: Array<{ exDate: string; amount: number }>, currency = 'USD') => ({ [symbol]: { currency, dividends, splits: [], readAt: '' } }) as unknown as ActionsBySymbol;
const none = paying('TSTA', []);
const ready = (...sales: SavedSale[]) => ({ state: 'ready' as const, sales });

describe('what happened on your line', () => {
  it('lists a purchase, a sale and a dividend, the newest first, each with its own words', () => {
    const { events, pins } = onYourLine({ holdings: [held({})], sales: ready(sale({})), actions: paying('TSTA', [{ exDate: '2026-12-08', amount: 0.25 }]), line });
    expect(events.map(({ kind, title, second }) => [kind, title, second])).toEqual([
      ['sell', 'Sold 10 TSTB', '15 Dec 2026 · US$262.40 each'],
      ['dividend', 'TSTA dividend', 'Ex-date 8 Dec 2026 · US$5.00 on 20 shares'],
      ['buy', 'Bought TSTA', '1 Dec 2026 · 20 still held, US$141.20 each'],
    ]);
    expect(pins).toEqual([
      { kind: 'buy', at: 0, title: 'Bought · 1 Dec 2026', detail: 'TSTA, 20 still held, US$141.20 each' },
      { kind: 'dividend', at: 5, title: 'Dividend · ex-date 8 Dec 2026', detail: 'TSTA, US$5.00 on 20 shares' },
      { kind: 'sell', at: 10, title: 'Sold · 15 Dec 2026', detail: '10 TSTB at US$262.40' },
    ]);
  });

  it('gives a holding with no purchase date no mark, and names it', () => {
    const { events, notes } = onYourLine({ holdings: [held({}), held({ symbol: 'TSTC', purchaseDate: undefined })], sales: ready(), actions: none, line });
    expect(events.map(({ symbol }) => symbol)).toEqual(['TSTA']);
    expect(notes).toContain('Not marked, because no purchase date is saved: TSTC.');
  });

  it('draws one purchase of a stock on a day, however many are saved for it, at what they cost together', () => {
    const { events } = onYourLine({ holdings: [held({ quantity: 10, averagePrice: 100 }), held({ quantity: 30, averagePrice: 120 })], sales: ready(), actions: none, line });
    expect(events.map(({ second }) => second)).toEqual(['1 Dec 2026 · 40 still held, US$115.00 each on average']);
  });

  it('puts a day nothing traded on the last day before it, and leaves out what is before the line', () => {
    const { pins, events } = onYourLine({ holdings: [held({ purchaseDate: '2026-12-06' }), held({ symbol: 'TSTC', purchaseDate: '2026-11-20' })], sales: ready(), actions: { ...none, ...paying('TSTC', []) }, line });
    expect(events.map(({ day }) => day)).toEqual(['2026-12-06']);
    expect(pins.map(({ at }) => at)).toEqual([3]);
  });

  it('lists what is after the last close or where your line has no figure, without a mark, and says so', () => {
    const late = onYourLine({ holdings: [held({ purchaseDate: '2026-12-16' })], sales: ready(), actions: none, line });
    expect(late.events).toHaveLength(1);
    expect(late.pins).toEqual([]);
    expect(late.notes).toContain('1 of these has no mark, because your line has no figure for that day.');
    const before = onYourLine({ holdings: [], sales: ready(sale({ soldOn: '2026-12-02' })), actions: {}, line: { dates, own: line.own.map((value, place) => (place < 4 ? null : value)) } });
    expect(before.events).toHaveLength(1);
    expect(before.pins).toEqual([]);
  });

  it('never puts two marks within a finger of each other: a sale and a purchase win over a dividend', () => {
    const { events, pins, notes } = onYourLine({
      holdings: [held({}), held({ symbol: 'TSTC', purchaseDate: '2026-12-08' })],
      sales: ready(sale({ soldOn: '2026-12-15' })),
      actions: { ...paying('TSTA', [{ exDate: '2026-12-09', amount: 1 }]), ...paying('TSTC', []) },
      line,
    });
    expect(events).toHaveLength(4);
    expect(pins.map(({ kind }) => kind)).toEqual(['buy', 'buy', 'sell']);
    expect(notes).toContain('1 of these has no mark on the chart, because another mark is too close.');
    // 44px of the 206 a phone 320 wide gives the line.
    for (let place = 1; place < pins.length; place++) expect(((pins[place]!.at - pins[place - 1]!.at) / 10) * 206).toBeGreaterThanOrEqual(44);
  });

  it('counts a dividend only for shares bought before its ex-date, and never one still ahead', () => {
    const { events } = onYourLine({
      holdings: [held({ quantity: 10 }), held({ quantity: 5, purchaseDate: '2026-12-08' })],
      sales: ready(),
      actions: paying('TSTA', [{ exDate: '2026-12-01', amount: 1 }, { exDate: '2026-12-08', amount: 1 }, { exDate: '2026-12-14', amount: 1 }, { exDate: '2027-01-05', amount: 1 }]),
      line,
    });
    expect(events.filter(({ kind }) => kind === 'dividend').map(({ second }) => second)).toEqual(['Ex-date 14 Dec 2026 · US$15.00 on 15 shares', 'Ex-date 8 Dec 2026 · US$10.00 on 10 shares']);
  });

  it('says what could not be read, and never shows it as none', () => {
    const { notes } = onYourLine({ holdings: [held({})], sales: { state: 'failed' }, actions: null, line });
    expect(notes).toContain('Your saved sales could not be read, so none are shown.');
    expect(notes).toContain('Dividends could not be read for TSTA.');
    expect(onYourLine({ holdings: [held({})], sales: null, actions: paying('TSTA', [{ exDate: '2026-12-08', amount: 1 }], 'AUD'), line }).notes).toContain('Dividends could not be read for TSTA.');
  });

  it('gives no count, price or dividend while a split is in doubt, and no price where none is saved', () => {
    const doubt = onYourLine({ holdings: [held({ splitCheck: 'pending' } as Partial<PortfolioHolding>)], sales: ready(), actions: paying('TSTA', [{ exDate: '2026-12-08', amount: 1 }]), line });
    expect(doubt.events.map(({ second }) => second)).toEqual(['1 Dec 2026 · share count not checked, a split may have changed it']);
    // They were read, so it never says they were not.
    expect(doubt.notes).toEqual(['Dividends are not counted until the split is checked: TSTA.']);
    const free = onYourLine({ holdings: [held({ averagePrice: 0 })], sales: ready(sale({ price: null })), actions: none, line });
    expect(free.events.map(({ second }) => second)).toEqual(['15 Dec 2026 · price not saved', '1 Dec 2026 · 20 still held, no cost saved']);
  });

  it('never says a dividend was paid, and says when only some of the shares are counted', () => {
    const { events, pins, notes } = onYourLine({ holdings: [held({ quantity: 10 }), held({ quantity: 90, purchaseDate: undefined })], sales: ready(), actions: paying('TSTA', [{ exDate: '2026-12-14', amount: 1 }]), line });
    expect(events[0]!.second).toBe('Ex-date 14 Dec 2026 · US$10.00 on 10 shares');
    expect(notes).toContain('A dividend is marked on its ex-date, and the money usually comes later.');
    expect(notes).toContain('For TSTA, only the shares with a purchase date are counted.');
    expect(notes).toContain('Not marked, because no purchase date is saved: part of TSTA.');
    expect(JSON.stringify([events, pins, notes])).not.toMatch(/\bpaid\b/);
  });

  it('puts a first purchase dated on a weekend on the figure the line starts with', () => {
    // Bought on Saturday 5 December: the line has no figure until Monday 7 December.
    const from = { dates, own: line.own.map((value, place) => (place < 4 ? null : value)) };
    expect(onYourLine({ holdings: [held({ purchaseDate: '2026-12-05' })], sales: ready(), actions: none, line: from }).pins.map(({ at }) => at)).toEqual([4]);
    // A sale that long before your line has a figure is not what starts it.
    expect(onYourLine({ holdings: [], sales: ready(sale({ soldOn: '2026-12-05' })), actions: {}, line: from }).pins).toEqual([]);
  });

  it('says so when the account reads as signed out, as when the read failed', () => {
    expect(onYourLine({ holdings: [held({})], sales: { state: 'signed-out' }, actions: none, line }).notes).toContain('Your saved sales could not be read, so none are shown.');
  });

  it('says that a sale does not move the line, only when one is listed', () => {
    const words = 'Your line follows what you hold now, so a sale is marked but does not move it.';
    expect(onYourLine({ holdings: [held({})], sales: ready(sale({})), actions: none, line }).notes).toContain(words);
    expect(onYourLine({ holdings: [held({})], sales: ready(), actions: none, line }).notes).toEqual([]);
  });
});
