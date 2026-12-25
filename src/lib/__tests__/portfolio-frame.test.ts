/** The whole-portfolio frame: currencies are converted before adding, and only like is compared. */
import { describe, expect, it } from 'vitest';
import { compareWithIndex, coverWords, gapWords, leftOutWords, notCompared, notComparedWords, sameMoneyLines, spread } from '@/lib/portfolio-frame';
import { parseAdjusted } from '@/lib/market/adjusted-closes';
import type { ActionsBySymbol } from '@/lib/request-holding-actions';
import type { PortfolioHolding } from '@/types/scanner';

const held = (patch: Partial<PortfolioHolding>): PortfolioHolding =>
  ({ symbol: 'NVDA', quantity: 10, averagePrice: 100, marketValue: 1500, currency: 'USD', purchaseDate: '2026-01-05', ...patch }) as PortfolioHolding;

describe('how the book is spread', () => {
  const book = [held({}), held({ symbol: 'BHP.AX', currency: 'AUD', marketValue: 750 }), held({ symbol: 'VOD.L', currency: 'GBP' })];

  it('converts US dollars before taking shares, and names what it leaves out', () => {
    const result = spread(book, 1.5);
    expect(result.totalAud).toBe(3000);
    expect(result.byCurrency).toEqual([{ name: 'USD', percent: 75 }, { name: 'AUD', percent: 25 }]);
    expect(result.byName[0]).toEqual({ name: 'NVDA', percent: 75 });
    expect(result.byTheme).toEqual(expect.arrayContaining([{ name: 'AI', percent: 75 }, { name: 'Chips', percent: 75 }, { name: 'No theme listed', percent: 25 }]));
    expect(result.leftOut).toEqual(['VOD.L']);
  });

  it('adds no US dollar value when there is no rate', () => {
    expect(spread(book, null).totalAud).toBe(750);
    expect(spread(book, null).leftOut).toEqual(['NVDA', 'VOD.L']);
  });

  it('names a share bought on several days once', () => {
    const twice = [held({}), held({ purchaseDate: '2026-03-05', marketValue: 300 }), held({ symbol: 'VOD.L', currency: 'GBP' }), held({ symbol: 'VOD.L', currency: 'GBP', purchaseDate: '2026-03-05' })];
    expect(spread(twice, 1.5).leftOut).toEqual(['VOD.L']);
    expect(spread(twice, 1.5).byName).toEqual([{ name: 'NVDA', percent: 100 }]);
  });
});

describe('the same money in an index', () => {
  const index = { dates: ['2026-01-02', '2026-01-06', '2026-12-04'], closes: [100, 105, 120] };

  it('uses the last close on or before the purchase date', () => {
    const [row] = compareWithIndex([held({})], { USD: index });
    expect(row).toMatchObject({ index: 'S&P 500', counted: 1, skipped: 0 });
    expect(row!.yoursPct).toBeCloseTo(50);
    expect(row!.indexPct).toBeCloseTo(20);
  });

  it('sets each purchase of a share against the index from its own day, and counts the share once', () => {
    const lots = [held({}), held({ purchaseDate: '2026-01-06' })];
    const [row] = compareWithIndex(lots, { USD: index });
    expect(row).toMatchObject({ counted: 1, skipped: 0 });
    expect(row!.indexPct).toBeCloseTo((120 / 100 + 120 / 105) * 50 - 100);
    const [left] = compareWithIndex([held({}), held({ symbol: 'AMD', purchaseDate: undefined }), held({ symbol: 'AMD', purchaseDate: null })], { USD: index });
    expect(left).toMatchObject({ counted: 1, skipped: 1 });
  });

  it('leaves out a holding with no date, or bought before the series starts', () => {
    const [row] = compareWithIndex([held({}), held({ symbol: 'AMD', purchaseDate: undefined }), held({ symbol: 'MU', purchaseDate: '2019-01-01' })], { USD: index });
    expect(row).toMatchObject({ counted: 1, skipped: 2 });
    expect(compareWithIndex([held({ purchaseDate: undefined })], { USD: index })).toEqual([]);
  });
});

describe('what the comparison leaves out', () => {
  const index = { dates: ['2026-01-02', '2026-01-06', '2026-12-04'], closes: [100, 105, 120] };
  const book = [
    held({}),
    held({ symbol: 'AMD', purchaseDate: undefined, marketValue: 500 }),
    held({ symbol: 'MU', purchaseDate: '2019-01-01', marketValue: 1000 }),
    held({ symbol: 'INTC', averagePrice: 0, marketValue: 1000 }),
    held({ symbol: 'TSLA', splitCheck: 'failed', marketValue: 1000 }),
  ];

  it('names each holding it left out with its own reason, and how much of the value it covers', () => {
    const [row] = compareWithIndex(book, { USD: index });
    expect(row!.leftOut).toEqual([
      { symbol: 'AMD', reason: 'date', partly: false },
      { symbol: 'MU', reason: 'early', partly: false },
      { symbol: 'INTC', reason: 'cost', partly: false },
      { symbol: 'TSLA', reason: 'split', partly: false },
    ]);
    // 1,500 counted of 5,000 held.
    expect(row!.coveredPct).toBeCloseTo(30);
    expect(row!.seriesFrom).toBe('2026-01-02');
    // The return itself is still the counted holding's alone.
    expect(row!.yoursPct).toBeCloseTo(50);
  });

  it('says the figure is for part of the holdings, and lists the names in one sentence', () => {
    const [row] = compareWithIndex(book, { USD: index });
    expect(coverWords(row!)).toBe('Part of your USD holdings (30% of their value)');
    expect(leftOutWords(row!.leftOut, row!.seriesFrom)).toBe(
      'Left out: AMD (no purchase date); MU (bought before the index figures start, 2 Jan 2026); INTC (no cost saved); TSLA (split not checked).',
    );
  });

  it('says nothing more when every holding is counted', () => {
    const [row] = compareWithIndex([held({}), held({ symbol: 'AMD' })], { USD: index });
    expect(row).toMatchObject({ leftOut: [], skipped: 0 });
    expect(row!.coveredPct).toBeCloseTo(100);
    expect(coverWords(row!)).toBe('Your USD holdings');
    expect(leftOutWords(row!.leftOut, row!.seriesFrom)).toBeNull();
  });

  it('gives no share of the value when a holding left out has no price', () => {
    const [row] = compareWithIndex([held({}), held({ symbol: 'AMD', marketValue: Number.NaN })], { USD: index });
    expect(row!.leftOut).toEqual([{ symbol: 'AMD', reason: 'price', partly: false }]);
    expect(row!.coveredPct).toBeNull();
    expect(coverWords(row!)).toBe('Part of your USD holdings');
    expect(leftOutWords(row!.leftOut, row!.seriesFrom)).toBe('Left out: AMD (no price).');
  });

  it('blames the split, not the price, when a share count cannot be told across one', () => {
    const [row] = compareWithIndex([held({}), held({ symbol: 'AMD', marketValue: Number.NaN, purchaseDate: undefined, splitUnclear: true })], { USD: index });
    expect(row!.leftOut).toEqual([{ symbol: 'AMD', reason: 'unclear', partly: false }]);
    expect(row!.coveredPct).toBeNull();
    expect(leftOutWords(row!.leftOut, row!.seriesFrom)).toBe('Left out: AMD (share count unclear after a split).');
  });

  it('says part of a share when one purchase of it is counted and another is not', () => {
    const [row] = compareWithIndex([held({}), held({ purchaseDate: '2019-01-01', marketValue: 500 })], { USD: index });
    expect(row).toMatchObject({ counted: 1, skipped: 1, leftOut: [{ symbol: 'NVDA', reason: 'early', partly: true }] });
    expect(row!.coveredPct).toBeCloseTo(75);
    expect(leftOutWords(row!.leftOut, row!.seriesFrom)).toBe('Left out: part of NVDA (bought before the index figures start, 2 Jan 2026).');
  });

  it('puts names with the same reason together, and never rounds a part up to the whole', () => {
    const undated = (symbol: string) => held({ symbol, purchaseDate: undefined, marketValue: 1 });
    const [row] = compareWithIndex([held({}), undated('AMD'), undated('MU'), undated('INTC')], { USD: index });
    expect(leftOutWords(row!.leftOut, row!.seriesFrom)).toBe('Left out: AMD, MU and INTC (no purchase date).');
    // 1,500 of 1,503 is 99.8%.
    expect(coverWords(row!)).toBe('Part of your USD holdings (99% of their value)');
    expect(coverWords({ ...row!, coveredPct: 0.4 })).toBe('Part of your USD holdings (under 1% of their value)');
  });

  it('names a currency with holdings and no comparison, and why', () => {
    const holdings = [held({ purchaseDate: undefined }), held({ symbol: 'AMD', purchaseDate: undefined }), held({ symbol: 'BHP.AX', currency: 'AUD' })];
    const indices = { USD: index, AUD: null };
    const compared = compareWithIndex(holdings, indices);
    expect(compared).toEqual([]);
    const missing = notCompared(holdings, compared, indices);
    expect(missing).toEqual([
      { currency: 'USD', index: 'S&P 500', unread: false, seriesFrom: '2026-01-02', leftOut: [{ symbol: 'NVDA', reason: 'date', partly: false }, { symbol: 'AMD', reason: 'date', partly: false }] },
      { currency: 'AUD', index: 'ASX 200', unread: true, seriesFrom: null, leftOut: [] },
    ]);
    expect(notComparedWords(missing[0]!)).toBe('No return against the S&P 500 for your USD holdings: none could be counted.');
    expect(leftOutWords(missing[0]!.leftOut, missing[0]!.seriesFrom)).toBe('Left out: NVDA and AMD (no purchase date).');
    expect(notComparedWords(missing[1]!)).toBe('The ASX 200 could not be read, so your AUD holdings are not set against it.');
  });

  it('says it is the fund figures that start too late when the money is set against the fund', () => {
    const fund = { dates: ['2026-01-02', '2026-01-06', '2026-12-04'], closes: [100, 105, 122] };
    const none: ActionsBySymbol[string] = { currency: 'USD', dividends: [], splits: [], readAt: '', closes: {} };
    const [row] = compareWithIndex([held({}), held({ symbol: 'MU', purchaseDate: '2019-01-01' })], { USD: index }, { USD: fund }, { NVDA: none, MU: none });
    expect(row).toMatchObject({ withDividends: true, index: 'S&P 500 fund (SPY)', seriesFrom: '2026-01-02' });
    expect(leftOutWords(row!.leftOut, row!.seriesFrom, row!.withDividends)).toBe('Left out: MU (bought before the fund figures start, 2 Jan 2026).');
  });

  it('names three and counts the rest when one reason leaves out more than four', () => {
    const undated = (symbol: string) => held({ symbol, purchaseDate: undefined, marketValue: 1 });
    const many = ['AMD', 'MU', 'INTC', 'TSLA', 'KO', 'PEP'].map(undated);
    const [row] = compareWithIndex([held({}), ...many], { USD: index });
    // Every name is still in the result; the sentence alone is shortened.
    expect(row!.leftOut.map(({ symbol }) => symbol)).toEqual(['AMD', 'MU', 'INTC', 'TSLA', 'KO', 'PEP']);
    expect(leftOutWords(row!.leftOut, row!.seriesFrom)).toBe('Left out: AMD, MU, INTC and 3 more (no purchase date).');
    const [four] = compareWithIndex([held({}), ...many.slice(0, 4)], { USD: index });
    expect(leftOutWords(four!.leftOut, four!.seriesFrom)).toBe('Left out: AMD, MU, INTC and TSLA (no purchase date).');
  });

  it('does not call a split check still running one that failed', () => {
    const [row] = compareWithIndex([held({}), held({ symbol: 'TSLA', splitCheck: 'pending' }), held({ symbol: 'AMD', splitCheck: 'failed' })], { USD: index });
    expect(row!.leftOut).toEqual([
      { symbol: 'TSLA', reason: 'checking', partly: false },
      { symbol: 'AMD', reason: 'split', partly: false },
    ]);
    expect(leftOutWords(row!.leftOut, row!.seriesFrom)).toBe('Left out: TSLA (checking for a split); AMD (split not checked).');
  });

  it('does not name a currency that was compared, or one with no holdings', () => {
    const compared = compareWithIndex([held({})], { USD: index });
    expect(notCompared([held({})], compared, { USD: index })).toEqual([]);
  });
});

describe('the same money over time', () => {
  const DAYS = ['2026-01-02', '2026-01-05', '2026-06-01', '2026-12-04'];
  const on = (closes: number[], days = DAYS) => ({ dates: days, closes });
  const index = on([98, 100, 110, 120]);
  const nvda = on([95, 100, 130, 150]);
  const round = (values: Array<number | null>) => values.map((value) => (value === null ? null : Number(value.toFixed(3))));

  it('draws one purchase from the day its money went in, and ends on the comparison\'s own figures', () => {
    const book = [held({})];
    const [row] = compareWithIndex(book, { USD: index });
    const lines = sameMoneyLines(book, row!, { NVDA: nvda }, { USD: index })!;
    // The close of 2 January is before the purchase, so it is not a day on the picture.
    expect(lines.days).toEqual(['2026-01-05', '2026-06-01', '2026-12-04']);
    expect(round(lines.yours)).toEqual([0, 30, 50]);
    expect(round(lines.index)).toEqual([0, 10, 20]);
    expect(lines.yours[2]).toBe(row!.yoursPct);
    expect(lines.index[2]).toBe(row!.indexPct);
  });

  it('moves neither line on the day more money goes in: each gain is a share of all the money counted', () => {
    const days = ['2026-01-02', '2026-01-05', '2026-03-02', '2026-06-01', '2026-12-04'];
    const market = on([98, 100, 105, 110, 120], days);
    const share = on([95, 100, 120, 130, 150], days);
    // 1,000 goes in on 5 January and 3,900 more on 1 June, at that day's close: 4,900 in all.
    const book = [held({}), held({ quantity: 30, averagePrice: 130, marketValue: 4500, purchaseDate: '2026-06-01' })];
    const [row] = compareWithIndex(book, { USD: market });
    const lines = sameMoneyLines(book, row!, { NVDA: share }, { USD: market })!;
    // By March the first 1,000 had gained 200, which is 4.082% of 4,900. By June it had gained 300, and the new
    // money nothing: 6.122%. The line does not fall on the day of the purchase.
    expect(round(lines.yours)).toEqual([0, 4.082, 6.122, 22.449]);
    // The index side: the 1,000 at 100, then at 105 and 110, and 3,900 that went in at 110.
    expect(round(lines.index)).toEqual([0, 1.02, 2.041, 11.317]);
    expect(row!.yoursPct).toBeCloseTo(22.449, 3);
    expect(row!.indexPct).toBeCloseTo(11.317, 3);
  });

  it('ends on the headline when the price on the page is newer than the last close', () => {
    const book = [held({ marketValue: 1600 })];
    const [row] = compareWithIndex(book, { USD: index });
    const lines = sameMoneyLines(book, row!, { NVDA: nvda }, { USD: index })!;
    expect(round(lines.yours)).toEqual([0, 30, 60]);
  });

  it('adds the dividends due by each day when the comparison counts them, against the fund', () => {
    const fund = on([98, 100, 112, 125]);
    const actions = { NVDA: { currency: 'USD', dividends: [{ exDate: '2026-03-01', amount: 1 }, { exDate: '2026-09-01', amount: 2 }], splits: [], readAt: '', closes: {} } };
    const book = [held({})];
    const [row] = compareWithIndex(book, { USD: index }, { USD: fund }, actions);
    expect(row!.withDividends).toBe(true);
    const lines = sameMoneyLines(book, row!, { NVDA: nvda }, { USD: index }, { USD: fund }, actions)!;
    // By June the 10 shares were due 10; by December 30.
    expect(round(lines.yours)).toEqual([0, 31, 53]);
    expect(round(lines.index)).toEqual([0, 12, 25]);
    // Without the fund or the dividends there is no line for a comparison that counts them.
    expect(sameMoneyLines(book, row!, { NVDA: nvda }, { USD: index })).toBeNull();
  });

  it('counts the purchases the comparison counted, and no others', () => {
    const book = [held({}), held({ symbol: 'AMD', purchaseDate: undefined, marketValue: 900 })];
    const [row] = compareWithIndex(book, { USD: index });
    const lines = sameMoneyLines(book, row!, { NVDA: nvda, AMD: on([10, 20, 30, 40]) }, { USD: index })!;
    expect(round(lines.yours)).toEqual([0, 30, 50]);
  });

  it('draws nothing when a counted holding has no closes, and leaves a gap where its closes start late', () => {
    const book = [held({})];
    const [row] = compareWithIndex(book, { USD: index });
    expect(sameMoneyLines(book, row!, { NVDA: null }, { USD: index })).toBeNull();
    expect(sameMoneyLines(book, row!, {}, { USD: index })).toBeNull();
    const late = sameMoneyLines(book, row!, { NVDA: on([130, 150], DAYS.slice(2)) }, { USD: index })!;
    // No close is known for the day of the purchase: the point is missing, never nought.
    expect(round(late.yours)).toEqual([null, 30, 50]);
    expect(round(late.index)).toEqual([0, 10, 20]);
  });
});

describe('with dividends', () => {
  const index = { dates: ['2026-01-02', '2026-12-04'], closes: [100, 120] };
  const fund = { dates: ['2026-01-02', '2026-12-04'], closes: [100, 122] };
  const paid = (currency: string, ...dividends: Array<[string, number]>): ActionsBySymbol[string] =>
    ({ currency, dividends: dividends.map(([exDate, amount]) => ({ exDate, amount })), splits: [], readAt: '', closes: {} });

  it('adds only what the shares were due after they were bought, up to the fund\'s last day', () => {
    const actions = { NVDA: paid('USD', ['2025-12-01', 7], ['2026-01-05', 7], ['2026-03-01', 1], ['2026-09-01', 2], ['2026-12-20', 7]) };
    const [row] = compareWithIndex([held({})], { USD: index }, { USD: fund }, actions);
    expect(row).toMatchObject({ withDividends: true, dividends: 30, since: '2026-01-05', index: 'S&P 500 fund (SPY)' });
    expect(row!.yoursPct).toBeCloseTo(53);
    expect(row!.indexPct).toBeCloseTo(22);
    expect(row!.gapPts).toBeCloseTo(31);
  });

  it('goes back to price only on both sides when any counted holding\'s dividends are unknown or in another currency', () => {
    const two = [held({}), held({ symbol: 'AMD' })];
    for (const amd of [null, paid('EUR', ['2026-03-01', 1])]) {
      const [row] = compareWithIndex(two, { USD: index }, { USD: fund }, { NVDA: paid('USD', ['2026-03-01', 1]), AMD: amd });
      expect(row).toMatchObject({ withDividends: false, dividends: 0, index: 'S&P 500', counted: 2 });
      expect(row!.yoursPct).toBeCloseTo(50);
    }
  });

  it('says ahead, behind or about level', () => {
    const row = compareWithIndex([held({})], { USD: index })[0]!;
    expect(gapWords(row)).toBe('30.0 points ahead of the S&P 500');
    expect(gapWords({ ...row, gapPts: -2.14 })).toBe('2.1 points behind the S&P 500');
    expect(gapWords({ ...row, gapPts: -0.4 })).toBe('About level with the S&P 500');
  });

  it('reads the restated closes, skipping days without one', () => {
    const chart = (adjclose: unknown) => ({ chart: { result: [{ meta: { exchangeTimezoneName: 'America/New_York' }, timestamp: [1767364200, 1767623400, 1767709800], indicators: { adjclose: [{ adjclose }] } }] } });
    expect(parseAdjusted(chart([100, null, 101.5]))).toEqual({ dates: ['2026-01-02', '2026-01-06'], closes: [100, 101.5] });
    expect(parseAdjusted(chart(undefined))).toBeNull();
    expect(parseAdjusted({})).toBeNull();
  });
});
