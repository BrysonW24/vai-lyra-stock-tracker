/** One stored form per ticker: the caller must save the symbol that was actually registered. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const existing = new Set<string>();
const upsert = vi.fn(async () => ({ error: null }));
const lookupMarketQuote = vi.fn();

vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServiceClient: () => ({
    from: () => ({
      select: () => ({
        eq: (_column: string, symbol: string) => ({
          maybeSingle: async () => ({ data: existing.has(symbol) ? { symbol } : null, error: null }),
        }),
      }),
      upsert,
    }),
  }),
}));
vi.mock('@/lib/market/quote', () => ({ lookupMarketQuote: (symbol: string) => lookupMarketQuote(symbol) }));

import { ensureTickerExists } from '@/lib/supabase/ticker';

beforeEach(() => {
  existing.clear();
  upsert.mockClear();
  lookupMarketQuote.mockReset().mockResolvedValue({ valid: true, symbol: 'CBA.AX', currency: 'AUD', name: 'CommBank' });
});

describe('ensureTickerExists', () => {
  it('returns the resolved ASX symbol for a bare one', async () => {
    expect(await ensureTickerExists('cba')).toEqual({ ok: true, symbol: 'CBA.AX' });
  });

  it.each(['ASX:CBA', 'cba.asx', 'ASX:CBA.AX', '$cba.ax'])('folds %s to the stored form', async (typed) => {
    existing.add('CBA.AX');
    expect(await ensureTickerExists(typed)).toEqual({ ok: true, symbol: 'CBA.AX' });
    expect(lookupMarketQuote).not.toHaveBeenCalled();
  });
});
