import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({ result: { data: null as unknown, error: null as unknown }, audusd: null as number | null }));
vi.mock('@/lib/env', () => ({ env: { NEXT_PUBLIC_SUPABASE_URL: 'https://x.supabase.co', NEXT_PUBLIC_SUPABASE_ANON_KEY: 'anon' } }));
/** The list as the database answers it: the currencies asked for, biggest raw figure first, cut at the limit. */
vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({
    from: (table: string) => {
      type Listed = { currency: string | null; market_cap_m: number | null };
      let keep = (_row: Listed) => true;
      let most = Infinity;
      const chain: Record<string, unknown> = {
        select: () => chain,
        order: () => chain,
        in: (_column: string, currencies: string[]) => {
          keep = (row) => currencies.includes(row.currency ?? '');
          return chain;
        },
        or: (filter: string) => {
          const others = /^currency\.is\.null,currency\.not\.in\.\((.+)\)$/.exec(filter)?.[1]?.split(',');
          if (others) keep = (row) => !others.includes(row.currency ?? '');
          return chain;
        },
        limit: (count: number) => {
          most = count;
          return chain;
        },
        maybeSingle: async () => ({ data: table === 'market_context_snapshots' && state.audusd ? { payload: { audusd_price: state.audusd } } : null, error: null }),
        then: (resolve: (value: unknown) => unknown) => {
          const rows = state.result.data as Listed[] | null;
          return resolve({ ...state.result, data: rows && rows.filter(keep).sort((a, b) => (b.market_cap_m ?? -1) - (a.market_cap_m ?? -1)).slice(0, most) });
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
  state.audusd = null;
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

  describe('companies that match equally well', () => {
    const motor = (symbol: string, currency: string | null, market_cap_m: number | null) => ({ symbol, name: `Motor ${symbol}`, exchange: null, currency, market_cap_m, domain: null });
    const order = async (...rows: ReturnType<typeof motor>[]) => {
      state.result = { data: rows, error: null };
      return ((await (await ask('motor')).json()).stocks as Array<{ symbol: string }>).map((stock) => stock.symbol);
    };

    it('puts sizes known in US dollars first, biggest first, whatever the raw figure of the others', async () => {
      expect(await order(motor('7000.T', 'JPY', 45_000_000), motor('AAA', 'USD', 50_000), motor('BBB', 'USD', 900_000), motor('7001.T', 'JPY', 60_000_000), motor('CCC', null, 80_000_000)))
        .toEqual(['BBB', 'AAA', '7001.T', '7000.T', 'CCC']);
    });

    it('still finds the US company when more than forty others have a bigger raw figure', async () => {
      const yen = Array.from({ length: 60 }, (_, index) => motor(`${7000 + index}.T`, 'JPY', 1_000_000 + index));
      expect((await order(...yen, motor('AAA', 'USD', 50)))[0]).toBe('AAA');
    });

    it("sorts an ASX company among them at the day's rate, and after them when there is no rate", async () => {
      const rows = [motor('AAA', 'USD', 60_000), motor('BBB', 'USD', 70_000), motor('CCC.AX', 'AUD', 100_000)];
      state.audusd = 0.65; // A$100,000m is US$65,000m
      expect(await order(...rows)).toEqual(['BBB', 'CCC.AX', 'AAA']);
      state.audusd = null;
      expect(await order(...rows)).toEqual(['BBB', 'AAA', 'CCC.AX']);
    });

    it('does not turn over a figure that is only labelled Australian dollars, on another exchange', async () => {
      state.audusd = 0.65;
      expect(await order(motor('ZZZ', 'AUD', 900_000), motor('AAA', 'USD', 10))).toEqual(['AAA', 'ZZZ']);
    });
  });

  it('falls back to the seed when the table cannot be read, and answers nothing for an empty query', async () => {
    state.result = { data: null, error: { code: 'PGRST205' } };
    expect((await (await ask('cba')).json()).source).toBe('seed');
    expect(await (await ask('  ')).json()).toEqual({ stocks: [], source: 'none' });
  });
});
