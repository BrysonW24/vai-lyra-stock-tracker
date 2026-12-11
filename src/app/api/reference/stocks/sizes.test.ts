import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({ audusd: null as number | null }));
vi.mock('@/lib/env', () => ({ env: { NEXT_PUBLIC_SUPABASE_URL: 'https://x.supabase.co', NEXT_PUBLIC_SUPABASE_ANON_KEY: 'anon' } }));
vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({
    from: (table: string) =>
      table === 'reference_stocks'
        ? {
            select: () => ({
              in: async () => ({
                data: [
                  { symbol: 'NVDA', market_cap_m: 4_500_000, currency: 'USD' },
                  { symbol: 'CBA.AX', market_cap_m: 250_000, currency: 'AUD' },
                  { symbol: 'NOCAP', market_cap_m: null, currency: 'USD' },
                ],
                error: null,
              }),
            }),
          }
        : { select: () => ({ order: () => ({ limit: () => ({ maybeSingle: async () => ({ data: state.audusd ? { payload: { audusd_price: state.audusd } } : null }) }) }) }) },
  }),
}));

import { GET } from './route';
import type { NextRequest } from 'next/server';

type Body = { sizes: Record<string, number | null>; tiers: Record<string, { tier: string; marketCapUsdM: number }> };
const ask = async (symbols: string) =>
  (await (await GET({ nextUrl: new URL(`https://lyra.test/api/reference/stocks?symbols=${symbols}`) } as unknown as NextRequest)).json()) as Body;

beforeEach(() => {
  state.audusd = null;
});

describe('?symbols= keeps its caps and adds size bands (row 330)', () => {
  it('still answers sizes as before and adds a band for a USD name; a name with no cap has none', async () => {
    const body = await ask('NVDA,NOCAP,ZZZZ');
    expect(body.sizes.NVDA).toBe(4_500_000);
    expect(body.tiers.NVDA?.tier).toBe('mega');
    expect(body.tiers.NOCAP).toBeUndefined();
    expect(body.tiers.ZZZZ).toBeUndefined();
  });

  it('turns an AUD cap into US dollars with the stored rate (CBA is large, not mega) and gives no band without a rate', async () => {
    expect((await ask('CBA.AX')).tiers['CBA.AX']).toBeUndefined();
    state.audusd = 0.65;
    const body = await ask('CBA.AX');
    expect(body.sizes['CBA.AX']).toBe(250_000);
    expect(body.tiers['CBA.AX']).toEqual({ tier: 'large', marketCapUsdM: 162_500 });
  });
});
