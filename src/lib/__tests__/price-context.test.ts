import { describe, expect, it } from 'vitest';
import { MIN_OTHERS, priceContext, priceLines, type PriceRow } from '@/lib/price-context';

const others = (count: number): PriceRow[] => Array.from({ length: count }, (_, i) => ({ symbol: `P${i}`, pe: 10 + i, priceToSales: 1 + i }));

describe('price against the other scanned names', () => {
  it('sets profit against the middle of the others, itself left out', () => {
    const context = priceContext('NVDA', [{ symbol: 'NVDA', pe: 60, priceToSales: 20 }, ...others(21)]);
    expect(context).toEqual({ measure: 'profit', value: 60, middle: 20, others: 21, place: 'dearer' });
    expect(priceContext('LOW', [{ symbol: 'LOW', pe: 5, priceToSales: 1 }, ...others(20)])).toMatchObject({ middle: 19.5, place: 'cheaper' });
    expect(priceContext('MID', [{ symbol: 'MID', pe: 20.5, priceToSales: 1 }, ...others(21)])?.place).toBe('middle');
  });

  it("carries the name's own date and source, and not another name's", () => {
    const rows = [{ symbol: 'NVDA', pe: 60, priceToSales: 20, asOf: '2026-12-19', source: 'Finnhub company profile and metrics' }, ...others(21).map((row) => ({ ...row, asOf: '2026-12-14', source: 'Another source' }))];
    expect(priceContext('NVDA', rows)).toMatchObject({ asOf: '2026-12-19', source: 'Finnhub company profile and metrics', othersAsOf: { from: '2026-12-14', to: '2026-12-14' } });
    // One of the others with no day kept: no day is claimed for them.
    expect('othersAsOf' in priceContext('NVDA', rows.map((row, at) => (at === 1 ? { ...row, asOf: undefined } : row)))!).toBe(false);
    const bare = priceContext('NVDA', [{ symbol: 'NVDA', pe: 60, priceToSales: 20 }, ...rows.slice(1)])!;
    expect('asOf' in bare).toBe(false);
    expect('source' in bare).toBe(false);
  });

  it('uses sales only for a company that made a loss, never for a missing profit figure', () => {
    const loss = priceContext('LOSS', [{ symbol: 'LOSS', pe: -4, priceToSales: 3 }, ...others(25)]);
    expect(loss).toMatchObject({ measure: 'sales', value: 3, middle: 13 });
    expect(priceLines(loss!)[0]).toBe('It made no profit over the last 12 months, and the price is 3.0 times a year of its sales.');
    expect(priceContext('GAP', [{ symbol: 'GAP', pe: null, priceToSales: 3 }, ...others(25)])).toBeNull();
  });

  it('counts only others that made a profit, and says nothing on too few', () => {
    const rows = [{ symbol: 'NVDA', pe: 60, priceToSales: 20 }, ...others(MIN_OTHERS), { symbol: 'BAD', pe: -90, priceToSales: 2 }, { symbol: 'NONE', pe: null, priceToSales: null }];
    expect(priceContext('NVDA', rows)?.others).toBe(MIN_OTHERS);
    expect(priceContext('NVDA', rows.filter((row) => row.symbol !== 'P0'))).toBeNull();
    expect(priceContext('ZZZZ', rows)).toBeNull();
  });

  it('never calls a price right or wrong, or tells anyone to act', () => {
    for (const place of ['dearer', 'middle', 'cheaper'] as const) {
      const words = priceLines({ measure: 'profit', value: 145.2, middle: 28, others: 80, place }).join(' ');
      expect(words).toContain('145 times');
      expect(words).not.toMatch(/\b(buy|sell|overvalued|undervalued|fair value|should)\b/i);
    }
  });
});
