import { describe, expect, it } from 'vitest';
import { checkedCap, listedInUsd, plainSourceName } from '@/lib/market/cap-currency';

const JOB = 'Finnhub company profile and metrics';
type Db = Parameters<typeof listedInUsd>[0];

/** A stand-in for the weekly list that records what was asked. */
function list(answer: { data: unknown; error: unknown }) {
  const asked: string[][] = [];
  const db = { from: () => ({ select: () => ({ in: async (_column: string, symbols: string[]) => { asked.push(symbols); return answer; } }) }) };
  return { db: db as unknown as Db, asked };
}

describe('checkedCap', () => {
  it('keeps the figure of a US company marked USD, and drops the currency words from the source', () => {
    expect(checkedCap({ symbol: 'NVDA', market_cap: 4450, source_name: `${JOB}, market value in USD, country US` })).toEqual({ marketCap: 4450, note: null, sourceName: JOB });
  });

  it.each([
    ['TSM', 'TWD, country TW'], ['TSM', 'USD, country TW'], ['ASML', 'EUR, country NL'], ['SPOT', 'EUR, country LU'], ['SHOP', 'USD, country CA'], ['XYZ', 'USD, country unknown'], ['ABC', 'unknown, country US'],
  ])('leaves out the figure of %s, marked %s, and does not say which currency it is in', (symbol, label) => {
    const cap = checkedCap({ symbol, market_cap: 53550, source_name: `${JOB}, market value in ${label}` });
    expect(cap).toEqual({ marketCap: null, note: 'Market cap is left out because its currency is not certain.', sourceName: JOB });
  });

  it('takes an older row\'s answer from the weekly list, and shows no figure without one', () => {
    const old = { symbol: 'tsm', market_cap: 53550, source_name: JOB };
    expect(checkedCap(old, { TSM: false }).marketCap).toBeNull();
    expect(checkedCap({ symbol: 'nvda', market_cap: 4450, source_name: JOB }, { NVDA: true }).marketCap).toBe(4450);
    expect(checkedCap(old).marketCap).toBeNull();
    expect(checkedCap(old).note).toBe('Market cap is left out until the next nightly read (Tuesday to Saturday mornings, Sydney time), because its currency is not certain.');
    // ASML's euros look like a believable US dollar size, so only its currency can tell.
    expect(checkedCap({ symbol: 'ASML', market_cap: 482.1, source_name: JOB }, { ASML: false })).toMatchObject({ marketCap: null, note: 'Market cap is left out because its currency is not certain.' });
  });

  it('gives no reason when there was no figure to leave out', () => {
    expect(checkedCap({ symbol: 'NVDA', market_cap: null, source_name: JOB })).toEqual({ marketCap: null, note: null, sourceName: JOB });
  });
});

describe('listedInUsd', () => {
  it('asks only for rows that hold a figure and do not name its currency', async () => {
    const { db, asked } = list({ data: [{ symbol: 'NVDA', currency: 'usd', country: 'US' }, { symbol: 'TSM', currency: 'USD', country: 'TW' }, { symbol: 'AAA', currency: null, country: 'US' }], error: null });
    const found = await listedInUsd(db, [
      { symbol: 'NVDA', market_cap: 4450, source_name: JOB },
      { symbol: 'AAA', market_cap: 3, source_name: null },
      { symbol: 'AMD', market_cap: 350, source_name: `${JOB}, market value in USD, country US` },
      { symbol: 'TSM', market_cap: 53550, source_name: JOB },
      { symbol: 'ASML', market_cap: null, source_name: JOB },
    ]);
    expect(asked).toEqual([['NVDA', 'AAA', 'TSM']]);
    expect(found).toEqual({ NVDA: true, TSM: false });
  });

  it('answers nothing when the list cannot be read, so no figure is shown on a guess', async () => {
    expect(await listedInUsd(list({ data: null, error: { message: 'down' } }).db, [{ symbol: 'NVDA', market_cap: 1 }])).toEqual({});
  });
});

it('a source name without currency words is left as it is', () => {
  expect(plainSourceName(` ${JOB} `)).toBe(JOB);
  expect(plainSourceName('')).toBeNull();
});
