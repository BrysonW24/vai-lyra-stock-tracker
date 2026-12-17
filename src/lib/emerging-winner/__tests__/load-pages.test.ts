/**
 * A run scores about 300 companies, more than one read returns. The loader reads every page, so
 * "Ranked in this run" and the gate split count the whole run; any failed page makes the run
 * unavailable, never a part of it; and no run, or a run with no rows, say so rather than pass as off.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { EmergingWinnerResult } from '@/lib/emerging-winner/types';

const createSupabaseServerClient = vi.fn();
vi.mock('@/lib/supabase/server', () => ({ createSupabaseServerClient: () => createSupabaseServerClient() }));

import { loadEmergingWinnerQueue, PAGE } from '@/lib/emerging-winner/load';

const RUN = { id: 'r1', started_at: '2026-12-16T11:00:00Z', engine_version: 'ew-v1' };
let runs: { data: unknown; error: unknown };
let rows: EmergingWinnerResult[];
let failPage: number | null;
let reads: Array<[number, number]>;

const row = (i: number): EmergingWinnerResult => ({ symbol: `T${i}`, surfaced: i % 3 !== 0 } as EmergingWinnerResult);

function client() {
  return {
    from: (table: string) => {
      let range: [number, number] | null = null;
      const chain: Record<string, unknown> = {};
      for (const m of ['select', 'eq', 'order', 'limit']) chain[m] = () => chain;
      chain.range = (from: number, to: number) => {
        range = [from, to];
        return chain;
      };
      chain.then = (resolve: (v: unknown) => unknown) => {
        if (table === 'emerging_winner_runs') return Promise.resolve(runs).then(resolve);
        const [from, to] = range!;
        reads.push([from, to]);
        if (failPage === from / PAGE) return Promise.resolve({ data: null, error: { message: 'timeout' } }).then(resolve);
        return Promise.resolve({ data: rows.slice(from, to + 1).map((payload) => ({ payload })), error: null }).then(resolve);
      };
      return chain;
    },
  };
}

beforeEach(() => {
  runs = { data: [RUN], error: null };
  rows = [];
  failPage = null;
  reads = [];
  createSupabaseServerClient.mockReset().mockResolvedValue(client());
});

describe('loading a whole run', () => {
  it('reads all 300 rows across pages, so every count comes from the same full list', async () => {
    rows = Array.from({ length: 300 }, (_, i) => row(i));
    const queue = await loadEmergingWinnerQueue();
    expect(queue.queue).toHaveLength(300);
    expect(queue.queue.filter((r) => r.surfaced)).toHaveLength(200);
    expect(reads).toEqual([[0, PAGE - 1], [PAGE, 2 * PAGE - 1]]);
    expect(queue).toMatchObject({ demo: false, generated_at: RUN.started_at, engine_version: 'ew-v1' });
    expect(queue.empty).toBeUndefined();
  });

  it('reads one more page when a run is an exact number of pages', async () => {
    rows = Array.from({ length: PAGE }, (_, i) => row(i));
    expect((await loadEmergingWinnerQueue()).queue).toHaveLength(PAGE);
    expect(reads).toHaveLength(2);
  });

  it('is unavailable when the second page fails, never the first page passed off as the run', async () => {
    rows = Array.from({ length: 300 }, (_, i) => row(i));
    failPage = 1;
    expect(await loadEmergingWinnerQueue()).toMatchObject({ unavailable: true, demo: false, queue: [] });
  });

  it('says there is no run yet, rather than that the model is not switched on', async () => {
    runs = { data: [], error: null };
    const queue = await loadEmergingWinnerQueue();
    expect(queue.empty).toEqual({ reason: 'no_run' });
    expect(queue.demo).toBe(true);
  });

  it('says the latest run ranked nobody, with that run\'s date', async () => {
    const queue = await loadEmergingWinnerQueue();
    expect(queue.empty).toEqual({ reason: 'no_rows', runAt: RUN.started_at, version: 'ew-v1' });
  });
});
