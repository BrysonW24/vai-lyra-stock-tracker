import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({ result: { data: null as unknown, error: null as unknown } }));
vi.mock('@/lib/env', () => ({ env: { NEXT_PUBLIC_SUPABASE_URL: 'https://x.supabase.co', NEXT_PUBLIC_SUPABASE_ANON_KEY: 'anon' } }));
vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({
    from: () => ({ select: () => ({ or: () => ({ order: () => ({ limit: async () => state.result }) }) }) }),
  }),
}));

import { GET } from './route';
import type { NextRequest } from 'next/server';

const ask = (q: string) => GET({ nextUrl: new URL(`https://lyra.test/api/reference/stocks?q=${encodeURIComponent(q)}`) } as unknown as NextRequest);

beforeEach(() => {
  state.result = { data: null, error: null };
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
});
