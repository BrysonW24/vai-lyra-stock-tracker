/** What the after-tax page says. The figures are the drawing's: worth A$24,000, received A$6,400, a rate of 32%. */
import { describe, expect, it } from 'vitest';
import { AFTER_TAX_LEAVES_OUT, afterTax, type AfterTax } from '@/lib/true-return/after-tax';
import { averageRows, averageThisYear, heldCard, leavesOut, lessSold, lossesTyped, notCounted, openedRules, rateTyped, soldCard, sourceLines, sumSteps, sumTable, withoutAverage } from '@/lib/true-return/after-tax-words';
import type { Parcel, Parcels } from '@/lib/true-return/true-return';
import type { PortfolioHolding } from '@/types/scanner';

const TODAY = '2026-12-23';
const parcel = (patch: Partial<Parcel>): Parcel => ({ symbol: 'BHP.AX', currency: 'AUD', sharesToday: 100, boughtOn: '2024-02-01', cost: 1000, soldOn: null, worth: 1000, ...patch });
const book = (...parcels: Parcel[]): Parcels => ({ parcels, leftOut: [] });
const work = (parcels: Parcels, taxPct = 32, earlierLosses = 0) => afterTax({ book: parcels, taxPct, earlierLosses, rates: null, today: TODAY }) as AfterTax;
// Sold this year: gain 1,800 over 12 months and a loss of 400. Held: gain 4,000 over 12 months and 2,000 under.
const SOLD = [parcel({ soldOn: '2026-09-01', cost: 3000, worth: 4800 }), parcel({ symbol: 'CSL.AX', soldOn: '2026-10-01', boughtOn: '2026-08-03', cost: 2000, worth: 1600 })];
const HELD = [parcel({ cost: 10000, worth: 14000 }), parcel({ symbol: 'CBA.AX', boughtOn: '2026-08-03', cost: 8000, worth: 10000 })];

describe('what is typed', () => {
  it.each([['32', 32], ['32.5%', 32.5], [' 0 ', 0], ['100', 100], ['.5', 0.5]])('the rate %s is read', (text, rate) => expect(rateTyped(text)).toBe(rate));
  it.each(['', '320', '-3', '32,5', 'abc', '1e1', '%'])('the rate "%s" is not a rate', (text) => expect(rateTyped(text)).toBeNull());
  it.each([['', 0], ['1,200', 1200], ['A$1,200.50', 1200.5], ['$700', 700]])('losses of "%s" are read', (text, losses) => expect(lossesTyped(text)).toBe(losses));
  it.each(['-5', '1,2', 'some', 'A$'])('losses of "%s" are not an amount', (text) => expect(lossesTyped(text)).toBeNull());
});

describe('the cards', () => {
  it('are the drawing’s figures', () => {
    const read = work(book(...SOLD, ...HELD));
    // 2,000 + 5,800 - 400, the 5,800 halved: tax on 4,500 is 1,440, less the 224 already due.
    expect(heldCard(read)).toEqual({ kept: 22784, tax: 1216, whole: 24000, keptPct: 95, off: 0, lossesLeft: 0 });
    expect(soldCard(read)).toMatchObject({ kept: 6176, tax: 224, whole: 6400 });
    expect(lessSold(read)).toBe('A$1,440 less A$224 on shares already sold is A$1,216.');
    expect(sumSteps(read.held!.year, 32, 0).map(({ label, value }) => `${label} ${value}`)).toEqual([
      'Gains A$7,800', 'Losses taken off -A$400', '12-month discount, 50% -A$2,900', 'Gain that is taxed A$4,500', 'Tax at 32% A$1,440',
    ]);
    const { names, rows } = sumTable(read, 32, 0);
    expect(names).toEqual(['Sold', 'With all']);
    expect(rows.map(({ values }) => values.map(({ text }) => text))).toEqual([
      ['A$0', 'A$2,000'], ['A$1,800', 'A$5,800'], ['A$400', 'A$400'], ['A$700', 'A$2,900'], ['A$700', 'A$4,500'], ['A$224', 'A$1,440'],
    ]);
  });

  it('never keep more than the shares are worth when selling would lower the tax', () => {
    // A loss of 2,000 held against a taxed gain of 1,000 already made: 320 of tax goes, and 1,000 is left over.
    const read = work(book(parcel({ boughtOn: '2026-08-03', soldOn: '2026-09-01', cost: 1000, worth: 2000 }), parcel({ boughtOn: '2026-08-03', cost: 11000, worth: 9000 })));
    expect(heldCard(read)).toEqual({ kept: 9000, tax: 0, whole: 9000, keptPct: 100, off: 320, lossesLeft: 1000 });
    expect(lessSold(read)).toBe('A$0 is A$320 less than the A$320 on shares already sold.');
  });

  it('add up in whole dollars when the cents do not', () => {
    const read = work(book(parcel({ boughtOn: '2026-08-03', cost: 100.4, worth: 1000.5 })), 32.5);
    const card = heldCard(read)!;
    expect(card.kept + card.tax).toBe(card.whole);
  });

  it.each([[1000.6, 500.4, ['A$1,001', '-A$501', 'A$0', 'A$500']], [1000.4, 500.6, ['A$1,000', '-A$500', 'A$0', 'A$500']]])('show no discount where there is none, and still add up: %s less %s', (gain, loss, shown) => {
    const read = work(book(parcel({ boughtOn: '2026-08-03', cost: 1000, worth: 1000 + gain }), parcel({ symbol: 'CSL.AX', boughtOn: '2026-08-03', cost: 2000, worth: 2000 - loss })));
    expect(sumSteps(read.held!.year, 32, 0).slice(0, 4).map(({ value }) => value)).toEqual(shown);
    expect(sumTable(read, 32, 0).rows.slice(2, 5).map(({ values }) => values[0]!.text)).toEqual(shown.slice(1).map((value) => value.replace('-', '')));
  });

  it('name one column when nothing was sold', () => {
    const read = work(book(...HELD));
    expect(lessSold(read)).toBeNull();
    expect(sumSteps(read.held!.year, 32, 500)[1]!.label).toBe('Losses taken off, with earlier years');
    expect(sumTable(read, 32, 500)).toMatchObject({ names: ['If sold'], rows: expect.arrayContaining([expect.objectContaining({ measure: 'Losses taken off, with earlier years' })]) });
  });
});

describe('what is left out', () => {
  it('each name says why, a sale its day, and a name partly counted that it is', () => {
    const parcels: Parcels = { parcels: [parcel({ symbol: 'NAB.AX' })], leftOut: [
      { symbol: 'BHP.AX', currency: 'AUD', soldOn: null, reason: 'date' },
      { symbol: 'BHP.AX', currency: 'AUD', soldOn: null, reason: 'date' },
      { symbol: 'NAB.AX', currency: 'AUD', soldOn: null, reason: 'cost' },
      { symbol: 'WES.AX', currency: 'AUD', soldOn: '2026-08-04', reason: 'record' },
    ] };
    expect(notCounted(parcels, work(parcels).leftOut)).toEqual([
      { name: 'BHP', why: 'No purchase date' },
      { name: 'NAB', why: 'No cost saved, for part of it' },
      { name: 'WES', why: 'Which purchase it came from is not known, sold 4 Aug 2026' },
    ]);
  });

  it('a share in another currency is left out whole, not in part', () => {
    const parcels = book(parcel({ symbol: 'VOD.L', currency: 'GBP' }));
    expect(notCounted(parcels, work(parcels).leftOut)).toEqual([{ name: 'VOD.L', why: 'Not in US or Australian dollars' }]);
  });

  it('every sentence the sums give is on the page, bar the estimate, which is on every card', () => {
    const { you, shares } = leavesOut(book(parcel({ currency: 'USD' })), []);
    expect([...you, ...shares]).toEqual(AFTER_TAX_LEAVES_OUT.slice(1));
  });

  it('a sale kept at the average price is named and not counted, and what is still held of it is said', () => {
    const average = { ...SOLD[0]!, atAverage: true };
    const kept = withoutAverage(book(average, SOLD[1]!, parcel({})));
    expect(kept.book.parcels).toEqual([SOLD[1], parcel({})]);
    expect(averageRows(averageThisYear(kept.average, TODAY))).toEqual([{ name: 'BHP', why: 'Kept at an average price, sold 1 Sep 2026' }]);
    expect(averageThisYear(kept.average, '2027-07-02')).toEqual([]);
    expect(leavesOut(kept.book, kept.average).shares.join(' ')).toMatch(/so it is not counted\. What you still hold of that share/);
    expect(leavesOut(book(SOLD[1]!), kept.average).shares.join(' ')).not.toContain('What you still hold');
    expect(leavesOut(book(...SOLD), []).shares.join(' ')).not.toContain('average');
    // No US dollars, so nothing about changing them.
    expect(leavesOut(book(...SOLD), []).shares.join(' ')).not.toMatch(/US dollars|Reserve Bank/);
  });

  it('only a rule whose page was opened is shown', () => {
    expect(openedRules().length).toBeGreaterThan(0);
    expect(openedRules().every(({ opened, dated }) => opened && dated)).toBe(true);
  });
});

describe('the source line', () => {
  const holding = (symbol: string) => ({ symbol, priceBarDay: '2026-12-22', priceFinal: true }) as PortfolioHolding;
  const rates = { dates: ['2026-12-22'], audPerUsd: [1.52], source: 'European Central Bank', readOn: TODAY };
  const now = new Date('2026-12-22T22:00:00Z');

  it('gives the prices’ day, and no exchange rate to a book with no US dollars', () => {
    expect(sourceLines({ book: book(HELD[0]!), holdings: [holding('BHP.AX')], rates, today: TODAY, now })).toEqual(['Yahoo Finance closes, Tue 22 Dec 2026']);
  });
  it('gives the rate, its bank and its day where a US share is held', () => {
    expect(sourceLines({ book: book(parcel({ symbol: 'NVDA', currency: 'USD' })), holdings: [holding('NVDA')], rates, today: TODAY, now })[0])
      .toBe('Yahoo Finance closes, Tue 22 Dec 2026 · US$1 = A$1.52, European Central Bank, 22 Dec 2026');
  });
});
