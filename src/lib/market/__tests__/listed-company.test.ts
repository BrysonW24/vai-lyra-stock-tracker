import { beforeEach, describe, expect, it, vi } from 'vitest';

const answer = vi.hoisted(() => ({ value: { data: [] as unknown[] | null, error: null as unknown }, asked: [] as unknown[][], throws: false }));
vi.mock('@/lib/env', () => ({ env: { NEXT_PUBLIC_SUPABASE_URL: 'https://example.supabase.co', NEXT_PUBLIC_SUPABASE_ANON_KEY: 'anon' } }));
vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({
    from: (table: string) => ({
      select: () => ({
        eq: (column: string, value: string) => {
          answer.asked.push([table, column, value]);
          return { limit: async () => { if (answer.throws) throw new Error('down'); return answer.value; } };
        },
      }),
    }),
  }),
}));

import { listedByNameOnly } from '@/lib/market/listed-company';

const row = { name: 'Quiet Holdings', market_cap_m: null as number | null, industry: null as string | null, domain: null as string | null };

beforeEach(() => {
  answer.value = { data: [row], error: null };
  answer.asked = [];
  answer.throws = false;
});

describe('a company the weekly list holds by name alone', () => {
  it('gives its name, asked for by the symbol in capitals', async () => {
    expect(await listedByNameOnly(' quiet ')).toBe('Quiet Holdings');
    expect(answer.asked).toEqual([['reference_stocks', 'symbol', 'QUIET']]);
  });

  it.each([{ market_cap_m: 120 }, { industry: 'Banking' }, { domain: 'quiet.example' }])('says nothing about a company with %o', async (held) => {
    answer.value = { data: [{ ...row, ...held }], error: null };
    expect(await listedByNameOnly('QUIET')).toBeNull();
  });

  it('says nothing about a company whose sector Lyra holds in its own list, and does not ask', async () => {
    expect(await listedByNameOnly('cba.ax')).toBeNull();
    expect(answer.asked).toEqual([]);
  });

  it('claims nothing for a symbol the list does not hold, or when the read fails', async () => {
    answer.value = { data: [], error: null };
    expect(await listedByNameOnly('ZZZZ')).toBeNull();
    answer.value = { data: null, error: { message: 'no' } };
    expect(await listedByNameOnly('QUIET')).toBeNull();
    answer.throws = true;
    expect(await listedByNameOnly('QUIET')).toBeNull();
  });
});
