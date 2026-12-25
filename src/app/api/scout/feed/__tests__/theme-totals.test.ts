/** The theme totals add up only the nights counted by the newest labelling rule, and say how many that is. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

let runs: { theme_counts: Record<string, number> | null }[] = [];

vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: async () => ({
    from: (table: string) => {
      const answer = { data: table === 'scout_runs' ? runs : [], error: null, count: 0 };
      const query: Record<string, unknown> = { then: (done: (a: typeof answer) => unknown) => Promise.resolve(answer).then(done) };
      for (const step of ['select', 'order', 'limit', 'eq', 'gte']) query[step] = () => query;
      return query;
    },
  }),
}));

const { GET } = await import('../route');
const read = async () => (await (await GET()).json()) as { run: { themeCounts: Record<string, number> }; themeTotals: Record<string, number>; themeNights: number };

describe('stories per theme over the last nights', () => {
  beforeEach(() => { runs = []; });

  it('leaves out nights an earlier rule counted', async () => {
    runs = [
      { theme_counts: { rule: 2, 'fusion-energy': 1 } },
      { theme_counts: { rule: 2, 'fusion-energy': 2, 'power-grid': 4 } },
      { theme_counts: { 'fusion-energy': 40 } },
    ];
    const data = await read();
    expect(data.themeTotals).toEqual({ 'fusion-energy': 3, 'power-grid': 4 });
    expect(data.themeNights).toBe(2);
    expect(data.run.themeCounts).toEqual({ 'fusion-energy': 1 });
  });

  it('adds up every night while the rule has never been stored', async () => {
    runs = [{ theme_counts: { 'power-grid': 5 } }, { theme_counts: { 'power-grid': 6 } }, { theme_counts: null }];
    const data = await read();
    expect(data.themeTotals).toEqual({ 'power-grid': 11 });
    expect(data.themeNights).toBe(3);
  });
});
