/** Portfolio's one return, held and sold together. Figures worked by hand. */
import { describe, expect, it } from 'vitest';
import type { IndexSeries } from '@/lib/portfolio-frame';
import { heldAndSold } from '@/lib/true-return/held-and-sold';
import type { SoldLeftOut, SoldParcel, SoldShares } from '@/lib/true-return/sold-shares';
import type { PortfolioHolding } from '@/types/scanner';

const NOW = new Date('2026-12-24T02:00:00Z');
const held = (patch: Partial<PortfolioHolding> = {}): PortfolioHolding =>
  ({ symbol: 'NVDA', quantity: 10, averagePrice: 100, currentPrice: 150, marketValue: 1500, currency: 'USD', purchaseDate: '2026-01-05', priceBarDay: '2026-12-23', priceFinal: true, priceAsOf: '2026-12-23T21:00:00Z', ...patch }) as PortfolioHolding;
const gone = (patch: Partial<SoldParcel> = {}): SoldParcel => ({
  symbol: 'AMD', currency: 'USD', shares: 10, sharesToday: 10, boughtOn: '2026-01-05', cost: 1000, soldOn: '2026-03-02', worth: 700,
  tax: { twelveMonthsOn: '2027-01-05', heldOverTwelveMonths: false, taxYear: '2025-26' }, ...patch,
});
const lost = (patch: Partial<SoldLeftOut> = {}): SoldLeftOut => ({ symbol: 'ORCL', currency: 'USD', soldOn: '2026-05-04', shares: 5, reason: 'record', ...patch });
const sales = (parcels: SoldParcel[] = [], leftOut: SoldLeftOut[] = []): SoldShares => ({ parcels, leftOut, kept: {} });
const series = (rows: Array<[string, number]>): IndexSeries => ({ dates: rows.map(([day]) => day), closes: rows.map(([, close]) => close) });
const index = series([['2026-01-05', 100], ['2026-03-02', 110], ['2026-12-23', 150]]);
const rates = { dates: ['2026-01-05', '2026-03-02', '2026-12-23'], audPerUsd: [1.5, 1.6, 1.25], source: 'European Central Bank', readOn: '2026-12-24' };
const market = { indices: { USD: index, AUD: index }, rates };
type Given = Partial<Parameters<typeof heldAndSold>[0]>;
const read = (patch: Given = {}) => heldAndSold({ holdings: [held()], sold: sales([gone()]), market, actions: null, base: 'AUD', now: NOW, ...patch });
const words = (card: ReturnType<typeof heldAndSold>) => [...card.lines, ...card.facts].join('\n');

describe('the one return on Portfolio', () => {
  it('counts a loss on shares sold with the gain on those still held', () => {
    const card = read();
    // 1,000 is worth 1,500 and 1,000 brought in 700: 200 made on 2,000 paid.
    expect(card.label).toBe('Return, held and sold');
    expect(card.figure).toMatchObject({ value: '+10.0%', tone: 'up' });
    expect(card.figure!.money).toEqual([
      { figure: '+US$200.00', tone: 'up', words: 'on US$2,000.00 paid' },
      { figure: '+US$500.00', tone: 'up', words: 'on shares you hold' },
      { figure: '-US$300.00', tone: 'down', words: 'on shares you sold' },
    ]);
    // In the index: 1,500 held, and 1,100 on the day of the sale.
    expect(card.lines).toContain('The same money in the S&P 500 came to +30.0%.');
  });

  it('says why it can differ from the gain on the average price, only to someone who sold part of a holding', () => {
    const said = 'When you sell part of a holding, your oldest shares count as sold first here, while "Since you bought" uses the average price you paid, so the two can differ.';
    expect(read({ sold: sales([gone({ symbol: 'NVDA' })]) }).lines).toContain(said);
    // Another name sold in full, no sale at all, or nothing left: there is nothing to differ from.
    expect(read().lines).not.toContain(said);
    expect(read({ sold: sales() }).lines).not.toContain(said);
    expect(read({ holdings: [], sold: sales([gone({ symbol: 'NVDA' })]) }).lines).not.toContain(said);
  });

  it('says the buying fee was shared when a sale came off the average, and not that the oldest shares went first', () => {
    const fee = 'When you sell part of a holding, part of its buying fee goes with the shares sold here, while "Since you bought" keeps all of it on the shares you hold, so the two can differ.';
    const partly = sales([gone({ symbol: 'NVDA', atAverage: true })]);
    const card = read({ holdings: [held({ id: 'row-1', brokerageFee: 10 })], sold: { ...partly, feesSold: { 'row-1': { taken: 4, whole: 10 } } } });
    expect(card.lines).toContain(fee);
    expect(words(card)).not.toContain('oldest shares');
    // 1,000 + 10 - 4 held, and 1,000 sold.
    expect(card.figure!.money[0]!.words).toBe('on US$2,006.00 paid');
    // With no fee the two cannot differ, so neither is said.
    expect(words(read({ sold: partly }))).not.toContain('so the two can differ');
  });

  it('says where its figures are from and their day', () => {
    const { facts } = read();
    expect(facts).toContain('Your shares: prices at the last close, Wed 23 Dec, Yahoo Finance.');
    expect(facts).toContain('Index figures: Yahoo Finance, to 23 Dec 2026.');
  });

  it('keeps the price line of a name bought twice when only one purchase has a day', () => {
    const card = read({ holdings: [held(), held({ purchaseDate: null })], sold: sales() });
    expect(card.figure!.value).toBe('+50.0%');
    expect(card.facts).toContain('Shares you hold left out: part of NVDA (no purchase date).');
    expect(card.facts).toContain('Your shares: prices at the last close, Wed 23 Dec, Yahoo Finance.');
  });

  it('takes no price day from a name that is not in the figure', () => {
    const card = read({ holdings: [held(), held({ symbol: 'TSM', purchaseDate: null, priceBarDay: '2026-12-22' })] });
    expect(card.facts).toContain('Your shares: prices at the last close, Wed 23 Dec, Yahoo Finance.');
  });

  it('is named for the shares it counts when no sale is saved', () => {
    const card = read({ sold: sales() });
    expect(card.label).toBe('Return on shares you hold');
    expect(card.figure!.value).toBe('+50.0%');
    expect(card.figure!.money).toHaveLength(1);
    expect(card.lines).toContain('No sale is saved, so this is only the shares you hold.');
  });

  it('puts dividends in only where they were read for every share, sold ones included', () => {
    const paid = (amount: number) => ({ currency: 'USD', dividends: [{ exDate: '2026-02-02', amount }], splits: [], closes: {}, readAt: '2026-12-23T00:00:00Z' });
    const funds = { ...market, funds: { USD: index, AUD: index } };
    expect(read({ market: funds, actions: { NVDA: paid(1), AMD: paid(2) } }).lines).toContain('Yours counts US$30.00 of dividends.');
    expect(read({ market: funds, actions: { NVDA: paid(1), AMD: null } }).lines).toContain('Dividends are on neither side, as they could not all be read.');
  });
});

describe('the currency of the one return', () => {
  const bhp = held({ symbol: 'BHP.AX', currency: 'AUD', averagePrice: 40, quantity: 50, marketValue: 2500 });

  it('is the book\'s own when everything held and sold is in one, whatever the reader\'s total is in', () => {
    expect(read({ base: 'AUD' }).figure!.money[0]!.figure).toBe('+US$200.00');
    expect(read({ base: 'AUD', market: { ...market, rates: null } }).figure).not.toBeNull();
  });

  it('is the reader\'s for a book in both, each share at the rate of its own days', () => {
    const inAud = read({ holdings: [bhp], base: 'AUD' });
    // A$2,000 is A$2,500. US$1,000 at 1.50 was A$1,500, and US$700 at 1.60 is A$1,120.
    expect(inAud.figure!.money.map(({ figure }) => figure)).toEqual(['+A$120.00', '+A$500.00', '-A$380.00']);
    // The US$1,000 paid was A$1,500, and at the rate of the sale it is A$1,600.
    expect(inAud.lines).toContain('Of your return, +A$100.00 is from the exchange rate moving.');
    expect(words(inAud)).toContain('Exchange rates: European Central Bank, to 23 Dec 2026, worked out by Lyra from euro rates.');
    const inUsd = read({ holdings: [bhp], base: 'USD' });
    // A$2,000 at 1.50 was US$1,333.33, and A$2,500 at 1.25 is US$2,000.
    expect(inUsd.figure!.money.map(({ figure }) => figure)).toEqual(['+US$366.67', '+US$666.67', '-US$300.00']);
  });

  it('is not guessed when the daily rates were not read', () => {
    const card = read({ holdings: [bhp], market: { ...market, rates: null } });
    expect(card.figure).toBeNull();
    expect(words(card)).toContain('The daily exchange rates could not be read');
  });
});

describe('what the return leaves out', () => {
  it('counts the sales whose purchase is unknown and names them, and leaves their money out', () => {
    const card = read({ sold: sales([gone()], [lost(), lost({ symbol: 'SHOP', soldOn: '2026-06-01' })]) });
    expect(card.figure!.value).toBe('+10.0%');
    expect(card.facts).toContain('2 sales left out: ORCL and SHOP (which purchase it came from is not known).');
  });

  it('counts a sale of several purchases once, and says when part of it is in the figure', () => {
    const one = { tradeNumber: 'commsec:7' };
    const card = read({ sold: sales([gone({ symbol: 'ORCL', ...one })], [lost({ ...one, reason: 'cost' }), lost({ ...one, reason: 'cost' })]) });
    expect(card.facts).toContain('1 sale left out, in whole or in part: part of ORCL (no cost saved).');
  });

  it('tells two sales of one share on one day apart by the broker\'s own numbers', () => {
    const card = read({ sold: sales([], [lost({ tradeNumber: 'commsec:7' }), lost({ tradeNumber: 'commsec:8' })]) });
    expect(card.facts).toContain('2 sales left out: ORCL (which purchase it came from is not known).');
  });

  it('is not called held and sold when no sale could be counted', () => {
    const card = read({ sold: sales([], [lost()]) });
    expect(card.label).toBe('Return on shares you hold');
    expect(words(card)).toContain('1 sale left out');
    expect(words(card)).not.toContain('No sale is saved');
  });

  it('names a sale bought before the index figures start', () => {
    const card = read({ sold: sales([gone({ boughtOn: '2019-02-04' })]) });
    expect(card.facts).toContain('1 sale left out: AMD (bought before the index figures start).');
  });

  it('names a holding with no purchase date beside a sale', () => {
    const card = read({ holdings: [held(), held({ symbol: 'TSM', purchaseDate: null })] });
    expect(card.facts).toContain('Shares you hold left out: TSM (no purchase date).');
  });
});

describe('a return that cannot be given', () => {
  const cases: Array<[string, Given, string]> = [
    ['the sales were not read', { sold: null }, 'Your saved sales could not be read'],
    ['the market was not read', { market: null }, 'could not be read just now'],
    ['the index was not read', { market: { ...market, indices: { USD: null, AUD: null } } }, 'The index could not be read just now'],
    ['splits are still being read', { holdings: [held({ splitCheck: 'pending' })] }, 'waits while share splits are read'],
    ['nothing can be counted', { holdings: [held({ purchaseDate: null })], sold: sales([], [lost()]) }, 'None of your purchases could be counted'],
  ];
  it.each(cases)('says so and shows no figure when %s', (_, patch, says) => {
    const card = read(patch);
    expect(card.figure).toBeNull();
    expect(words(card)).toContain(says);
    expect(words(card)).not.toMatch(/\d%/);
  });
});
