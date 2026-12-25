import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({ result: { data: null as unknown, error: null as unknown } }));
vi.mock('@/lib/env', () => ({ env: { NEXT_PUBLIC_SUPABASE_URL: 'https://x.supabase.co', NEXT_PUBLIC_SUPABASE_ANON_KEY: 'anon' } }));
/** The list as the database answers it: only the rows the filters keep, biggest raw figure first, cut at the limit. */
vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({
    from: () => {
      type Listed = Record<string, string | number | null>;
      const keeps: Array<(row: Listed) => boolean> = [];
      const chain: Record<string, unknown> = {
        select: () => chain,
        order: () => chain,
        eq: (column: string, value: string) => {
          keeps.push((row) => row[column] === value);
          return chain;
        },
        or: (filter: string) => {
          if (filter === 'currency.is.null,currency.neq.USD,country.is.null,country.neq.US') keeps.push((row) => row.currency !== 'USD' || row.country !== 'US');
          return chain;
        },
        limit: async (count: number) => {
          const rows = state.result.data as Listed[] | null;
          const kept = rows?.filter((row) => keeps.every((keep) => keep(row))).sort((a, b) => Number(b.market_cap_m ?? -1) - Number(a.market_cap_m ?? -1));
          return { ...state.result, data: kept?.slice(0, count) ?? null };
        },
      };
      return chain;
    },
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
        { symbol: 'CBA.AX', name: 'Commonwealth Bank', exchange: 'ASX', currency: 'AUD', country: 'AU', market_cap_m: 250000, domain: 'commbank.com.au' },
        { symbol: 'CBAT', name: 'Cba Tech', exchange: 'NASDAQ', currency: 'USD', country: 'US', market_cap_m: 40, domain: null },
      ],
      error: null,
    };
    const body = await (await ask('cba')).json();
    expect(body.source).toBe('reference');
    expect(body.stocks[0]).toMatchObject({ symbol: 'CBA.AX', marketCapM: 250000, domain: 'commbank.com.au' });
  });

  describe('companies that match equally well', () => {
    const motor = (symbol: string, currency: string | null, market_cap_m: number | null, country: string | null = 'US') =>
      ({ symbol, name: `Motor ${symbol}`, exchange: null, currency, country, market_cap_m, domain: null });
    const order = async (q: string, ...rows: ReturnType<typeof motor>[]) => {
      state.result = { data: rows, error: null };
      return ((await (await ask(q)).json()).stocks as Array<{ symbol: string }>).map((stock) => stock.symbol);
    };

    it('puts sizes known in US dollars first, biggest first, whatever the raw figure of the others', async () => {
      expect(await order('motor',
        motor('YENA', 'JPY', 45_000_000, 'JP'), motor('AAA', 'USD', 50_000), motor('BBB', 'USD', 900_000),
        motor('YENB', 'JPY', 60_000_000, 'JP'), motor('NONE', 'USD', null), motor('CCC', null, 80_000_000),
      )).toEqual(['BBB', 'AAA', 'YENB', 'YENA', 'CCC', 'NONE']);
    });

    it('does not believe a US dollar mark on a company outside the US, or one with no country', async () => {
      // As the list holds them: rupiah and kroner, both marked USD.
      expect(await order('motor',
        motor('RUPIAH', 'USD', 381_290_723, 'ID'), motor('KRONER', 'USD', 305_597, 'DK'), motor('UNSAID', 'USD', 200_000, null), motor('AAA', 'USD', 10),
      )).toEqual(['AAA', 'RUPIAH', 'KRONER', 'UNSAID']);
    });

    it('still finds the US company when more than forty others have a bigger raw figure', async () => {
      const yen = Array.from({ length: 60 }, (_, index) => motor(`YEN${index}`, 'JPY', 1_000_000 + index, 'JP'));
      expect((await order('motor', ...yen, motor('AAA', 'USD', 50)))[0]).toBe('AAA');
    });

    it('finds a one letter symbol among hundreds of bigger names that start with it', async () => {
      const bigger = Array.from({ length: 200 }, (_, index) => motor(`A${index}`, 'USD', 100_000 + index));
      expect((await order('a', ...bigger, motor('A', 'USD', 30_000)))[0]).toBe('A');
    });
  });

  it('falls back to the seed when the table cannot be read, and answers nothing for an empty query', async () => {
    state.result = { data: null, error: { code: 'PGRST205' } };
    expect((await (await ask('cba')).json()).source).toBe('seed');
    expect(await (await ask('  ')).json()).toEqual({ stocks: [], source: 'none' });
  });
});
