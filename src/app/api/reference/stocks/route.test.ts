import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({ result: { data: null as unknown, error: null as unknown }, caps: { data: null as unknown, error: null as unknown }, fx: null as unknown }));
vi.mock('@/lib/env', () => ({ env: { NEXT_PUBLIC_SUPABASE_URL: 'https://x.supabase.co', NEXT_PUBLIC_SUPABASE_ANON_KEY: 'anon' } }));
vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({
    from: (table: string) => ({
      select: () => ({
        or: () => ({ order: () => ({ limit: async () => state.result }) }),
        in: async () => state.caps,
        order: () => ({ limit: () => ({ maybeSingle: async () => ({ data: state.fx, error: null }) }) }),
      }),
      _table: table,
    }),
  }),
}));

import { GET } from './route';
import type { NextRequest } from 'next/server';

const sizesOf = (symbols: string) => GET({ nextUrl: new URL(`https://lyra.test/api/reference/stocks?symbols=${symbols}`) } as unknown as NextRequest);
const ask = (q: string) => GET({ nextUrl: new URL(`https://lyra.test/api/reference/stocks?q=${encodeURIComponent(q)}`) } as unknown as NextRequest);

beforeEach(() => {
  state.result = { data: null, error: null };
  state.caps = { data: null, error: null };
  state.fx = null;
});

describe('GET /api/reference/stocks', () => {
  it('finds CBA from the bundled seed before the table has rows', async () => {
    const body = await (await ask('cba')).json();
    expect(body.source).toBe('seed');
    expect(body.stocks[0]).toMatchObject({ symbol: 'CBA.AX' });
  });

  it('answers from the reference list, with size and domain, when it has rows', async () => {
    state.result = {
      data: [
        { symbol: 'CBA.AX', name: 'Commonwealth Bank', exchange: 'ASX', currency: 'AUD', market_cap_m: 250000, domain: 'commbank.com.au' },
        { symbol: 'CBAT', name: 'Cba Tech', exchange: 'NASDAQ', currency: 'USD', market_cap_m: 40, domain: null },
      ],
      error: null,
    };
    const body = await (await ask('cba')).json();
    expect(body.source).toBe('reference');
    expect(body.stocks[0]).toMatchObject({ symbol: 'CBA.AX', marketCapM: 250000, domain: 'commbank.com.au' });
  });

  it('falls back to the seed when the table cannot be read, and answers nothing for an empty query', async () => {
    state.result = { data: null, error: { code: 'PGRST205' } };
    expect((await (await ask('cba')).json()).source).toBe('seed');
    expect(await (await ask('  ')).json()).toEqual({ stocks: [], source: 'none' });
  });

  it('gives each symbol its size band, converting an ASX cap to US dollars, and omits a name with no cap', async () => {
    state.caps = {
      data: [
        { symbol: 'NVDA', currency: 'USD', market_cap_m: 4_500_000 },
        { symbol: 'CBA.AX', currency: 'AUD', market_cap_m: 250_000 },
        { symbol: 'NOCAP', currency: 'USD', market_cap_m: null },
      ],
      error: null,
    };
    state.fx = { payload: { audusd_price: 0.65 } };
    const body = await (await sizesOf('NVDA,CBA.AX,NOCAP')).json();
    expect(body.source).toBe('reference');
    expect(body.sizes.NVDA.tier).toBe('mega');
    expect(body.sizes['CBA.AX']).toMatchObject({ tier: 'large', marketCapUsdM: 162500 });
    expect(body.sizes.NOCAP).toBeUndefined();
  });

  it('claims no size for an ASX name when there is no exchange rate', async () => {
    state.caps = { data: [{ symbol: 'CBA.AX', currency: 'AUD', market_cap_m: 250_000 }], error: null };
    const body = await (await sizesOf('CBA.AX')).json();
    expect(body.sizes['CBA.AX']).toBeUndefined();
  });
});
