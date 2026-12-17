import { readFileSync } from 'node:fs';
import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it } from 'vitest';
import { describeTickers, SCANNED_WHAT, tickerWords } from '@/lib/ticker-words';

const universe = [...readFileSync('workers/stock_scanner/universe.py', 'utf8').matchAll(/Ticker\("([^"]+)", "[^"]+", "([^"]*)", "([^"]*)", "([^"]*)"/g)];

const reference = (rows: unknown[], error: unknown = null) =>
  ({ from: () => ({ select: () => ({ in: async () => ({ data: error ? null : rows, error }) }) }) }) as unknown as SupabaseClient;

describe('what a ticker is, in plain words', () => {
  it('has a name, a sector, an industry and plain words for every scanned ticker', () => {
    expect(universe.length).toBeGreaterThan(60);
    for (const [, symbol, name, sector, industry] of universe) {
      expect([symbol, Boolean(name), Boolean(sector), Boolean(industry)]).toEqual([symbol, true, true, true]);
      expect(tickerWords(symbol)).toEqual({ symbol, name, what: SCANNED_WHAT[symbol] });
      expect(SCANNED_WHAT[symbol], symbol).toBeTruthy();
    }
    expect(tickerWords(' txn ')).toEqual({ symbol: 'TXN', name: 'Texas Instruments', what: 'chips' });
  });

  it('fills an unscanned ticker from the reference list, and never guesses', async () => {
    const [bank, unknown] = await describeTickers(['CBA.AX', 'ZZZZ'], reference([{ symbol: 'CBA.AX', name: 'CBA LTD', industry: 'Banking' }]));
    expect(bank).toEqual({ symbol: 'CBA.AX', name: 'Commonwealth Bank of Australia', what: 'banking' });
    expect(unknown).toEqual({ symbol: 'ZZZZ', name: null, what: null });
    expect(await describeTickers(['CBA.AX'], reference([], { message: 'down' }))).toEqual([{ symbol: 'CBA.AX', name: 'Commonwealth Bank of Australia', what: null }]);
  });
});
