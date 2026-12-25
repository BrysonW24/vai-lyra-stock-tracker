import { describe, expect, it } from 'vitest';
import { checkedCap, listedCurrencies, plainSourceName } from '@/lib/market/cap-currency';

const JOB = 'Finnhub company profile and metrics';
type Db = Parameters<typeof listedCurrencies>[0];

/** A stand-in for the weekly list that records what was asked. */
function list(answer: { data: unknown; error: unknown }) {
  const asked: string[][] = [];
  const db = { from: () => ({ select: () => ({ in: async (_column: string, symbols: string[]) => { asked.push(symbols); return answer; } }) }) };
  return { db: db as unknown as Db, asked };
}

describe('checkedCap', () => {
  it('keeps a figure the job saved in US dollars, and drops the currency words from the source', () => {
    expect(checkedCap({ symbol: 'NVDA', market_cap: 4450, source_name: `${JOB}, market value in USD` })).toEqual({ marketCap: 4450, note: null, sourceName: JOB });
  });

  it('says which currency a left out figure was in', () => {
    const cap = checkedCap({ symbol: 'TSM', market_cap: null, source_name: `${JOB}, market value in TWD` });
    expect(cap).toEqual({ marketCap: null, note: 'Market cap is left out because its source gives it in TWD, not US dollars.', sourceName: JOB });
  });

  it('takes an older row\'s currency from the weekly list, and shows no figure without one', () => {
    const old = { symbol: 'tsm', market_cap: 53550, source_name: JOB };
    expect(checkedCap(old, { TSM: 'TWD' }).marketCap).toBeNull();
    expect(checkedCap(old, { TSM: 'USD' }).marketCap).toBe(53550);
    expect(checkedCap(old).marketCap).toBeNull();
    expect(checkedCap(old).note).toContain('its currency was not saved');
  });

  it('gives no reason when there was no figure to leave out', () => {
    expect(checkedCap({ symbol: 'NVDA', market_cap: null, source_name: JOB })).toEqual({ marketCap: null, note: null, sourceName: JOB });
  });
});

describe('listedCurrencies', () => {
  it('asks only for rows that hold a figure and do not name its currency', async () => {
    const { db, asked } = list({ data: [{ symbol: 'NVDA', currency: 'usd' }, { symbol: 'AAA', currency: null }], error: null });
    const found = await listedCurrencies(db, [
      { symbol: 'NVDA', market_cap: 4450, source_name: JOB },
      { symbol: 'AAA', market_cap: 3, source_name: null },
      { symbol: 'AMD', market_cap: 350, source_name: `${JOB}, market value in USD` },
      { symbol: 'TSM', market_cap: null, source_name: JOB },
    ]);
    expect(asked).toEqual([['NVDA', 'AAA']]);
    expect(found).toEqual({ NVDA: 'USD' });
  });

  it('answers nothing when the list cannot be read, so no figure is shown on a guess', async () => {
    expect(await listedCurrencies(list({ data: null, error: { message: 'down' } }).db, [{ symbol: 'NVDA', market_cap: 1 }])).toEqual({});
  });
});

it('a source name without currency words is left as it is', () => {
  expect(plainSourceName(` ${JOB} `)).toBe(JOB);
  expect(plainSourceName('')).toBeNull();
});
