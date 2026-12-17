/**
 * A run scores about 300 companies, more than one read returns. The loader reads every page, so
 * "Ranked in this run" and the gate split count the whole run; any failed page makes the run
 * unavailable, never a part of it; a run still being written (or stopped part way) is passed over
 * for the newest finished one; and no run, a run with no rows, or no finished run say so with an
 * empty queue, never the illustrative names.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEMO_QUEUE } from '@/lib/emerging-winner/demo';
import type { EmergingWinnerResult } from '@/lib/emerging-winner/types';

const createSupabaseServerClient = vi.fn();
vi.mock('@/lib/supabase/server', () => ({ createSupabaseServerClient: () => createSupabaseServerClient() }));

import { loadEmergingWinnerQueue, PAGE, queueForLab } from '@/lib/emerging-winner/load';

interface Run { id: string; started_at: string; engine_version: string; candidate_count: number }
const run = (id: string, started_at: string, candidate_count: number): Run => ({ id, started_at, engine_version: 'ew-v1', candidate_count });
const RUN = run('r1', '2026-12-16T11:00:00Z', 0);
let runs: { data: unknown; error: unknown };
let rowsByRun: Record<string, EmergingWinnerResult[]>;
let failPage: number | null;
let reads: Array<[string, number, number]>;

const row = (i: number): EmergingWinnerResult => ({ symbol: `T${i}`, surfaced: i % 3 !== 0 } as EmergingWinnerResult);
const rowsFor = (n: number) => Array.from({ length: n }, (_, i) => row(i));

function client() {
  return {
    from: (table: string) => {
      let range: [number, number] | null = null;
      let head = false;
      let runId = '';
      const chain: Record<string, unknown> = {};
      for (const m of ['order', 'limit']) chain[m] = () => chain;
      chain.select = (_cols: string, opts?: { head?: boolean }) => {
        head = Boolean(opts?.head);
        return chain;
      };
      chain.eq = (_col: string, value: string) => {
        runId = value;
        return chain;
      };
      chain.range = (from: number, to: number) => {
        range = [from, to];
        return chain;
      };
      chain.then = (resolve: (v: unknown) => unknown) => {
        if (table === 'emerging_winner_runs') return Promise.resolve(runs).then(resolve);
        const rows = rowsByRun[runId] ?? [];
        if (head) return Promise.resolve({ count: rows.length, data: null, error: null }).then(resolve);
        const [from, to] = range!;
        reads.push([runId, from, to]);
        if (failPage === from / PAGE) return Promise.resolve({ data: null, error: { message: 'timeout' } }).then(resolve);
        return Promise.resolve({ data: rows.slice(from, to + 1).map((payload) => ({ payload })), error: null }).then(resolve);
      };
      return chain;
    },
  };
}

function finished(n: number) {
  runs = { data: [{ ...RUN, candidate_count: n }], error: null };
  rowsByRun = { r1: rowsFor(n) };
}

beforeEach(() => {
  runs = { data: [RUN], error: null };
  rowsByRun = {};
  failPage = null;
  reads = [];
  createSupabaseServerClient.mockReset().mockResolvedValue(client());
});

describe('loading a whole run', () => {
  it('reads all 300 rows across pages, so every count comes from the same full list', async () => {
    finished(300);
    const queue = await loadEmergingWinnerQueue();
    expect(queue.queue).toHaveLength(300);
    expect(queue.queue.filter((r) => r.surfaced)).toHaveLength(200);
    expect(reads).toEqual([['r1', 0, PAGE - 1], ['r1', PAGE, 2 * PAGE - 1]]);
    expect(queue).toMatchObject({ demo: false, generated_at: RUN.started_at, engine_version: 'ew-v1' });
    expect(queue.empty).toBeUndefined();
  });

  it('reads one more page when a run is an exact number of pages', async () => {
    finished(PAGE);
    expect((await loadEmergingWinnerQueue()).queue).toHaveLength(PAGE);
    expect(reads).toHaveLength(2);
  });

  it('is unavailable when the second page fails, never the first page passed off as the run', async () => {
    finished(300);
    failPage = 1;
    expect(await loadEmergingWinnerQueue()).toMatchObject({ unavailable: true, demo: false, queue: [] });
  });

  it('says there is no run yet with an empty queue, rather than the illustrative names', async () => {
    runs = { data: [], error: null };
    const queue = await loadEmergingWinnerQueue();
    expect(queue.empty).toEqual({ reason: 'no_run' });
    expect(queue).toMatchObject({ demo: false, queue: [] });
  });

  it('counts a lone run with no rows as unfinished, never as a run that ranked nobody', async () => {
    const queue = await loadEmergingWinnerQueue();
    expect(queue.empty).toEqual({ reason: 'unfinished', runAt: RUN.started_at });
    expect(queue).toMatchObject({ demo: false, queue: [] });
  });
});

describe('a run that is not whole', () => {
  it('passes over a half-written newest run for the finished one before it, with that run\'s date', async () => {
    runs = { data: [run('new', '2026-12-17T11:00:00Z', 0), run('old', '2026-12-16T11:00:00Z', 300)], error: null };
    // The newest run has 200 names in and has not written its candidate_count yet.
    rowsByRun = { new: rowsFor(200), old: rowsFor(300) };
    const queue = await loadEmergingWinnerQueue();
    expect(queue.queue).toHaveLength(300);
    expect(queue.generated_at).toBe('2026-12-16T11:00:00Z');
    expect(queue.passedOver).toEqual({ runAt: '2026-12-17T11:00:00Z' });
    expect(reads.every(([id]) => id === 'old')).toBe(true);
  });

  it('passes over a newest run with 0 rows and a count of 0 for the whole one behind it', async () => {
    runs = { data: [run('new', '2026-12-17T11:00:00Z', 0), run('old', '2026-12-16T11:00:00Z', 300)], error: null };
    rowsByRun = { old: rowsFor(300) };
    const queue = await loadEmergingWinnerQueue();
    expect(queue.empty).toBeUndefined();
    expect(queue.queue).toHaveLength(300);
    expect(queue.generated_at).toBe('2026-12-16T11:00:00Z');
    expect(queue.passedOver).toEqual({ runAt: '2026-12-17T11:00:00Z' });
  });

  it('says nothing was passed over when the newest run is whole', async () => {
    finished(300);
    expect((await loadEmergingWinnerQueue()).passedOver).toBeUndefined();
  });

  it('passes over a run that stopped part way, its count set but its rows short', async () => {
    runs = { data: [run('cut', '2026-12-17T11:00:00Z', 300), run('old', '2026-12-16T11:00:00Z', 250)], error: null };
    rowsByRun = { cut: rowsFor(200), old: rowsFor(250) };
    const queue = await loadEmergingWinnerQueue();
    expect(queue.queue).toHaveLength(250);
    expect(queue.generated_at).toBe('2026-12-16T11:00:00Z');
  });

  it('shows nothing of a half-written run with no finished run before it, and says so', async () => {
    runs = { data: [run('new', '2026-12-17T11:00:00Z', 0)], error: null };
    rowsByRun = { new: rowsFor(200) };
    const queue = await loadEmergingWinnerQueue();
    expect(queue).toMatchObject({ demo: false, queue: [], empty: { reason: 'unfinished', runAt: '2026-12-17T11:00:00Z' } });
    expect(reads).toEqual([]);
  });

  it('is unavailable when the count read fails', async () => {
    finished(300);
    createSupabaseServerClient.mockResolvedValue({
      from: (table: string) => {
        const chain: Record<string, unknown> = {};
        for (const m of ['select', 'eq', 'order', 'limit', 'range']) chain[m] = () => chain;
        chain.then = (resolve: (v: unknown) => unknown) =>
          Promise.resolve(table === 'emerging_winner_runs' ? runs : { count: null, error: { message: 'down' } }).then(resolve);
        return chain;
      },
    });
    expect(await loadEmergingWinnerQueue()).toMatchObject({ unavailable: true, queue: [] });
  });
});

describe('the Model Lab', () => {
  it('reads the illustrative set on its own when there is no finished run', () => {
    expect(queueForLab({ queue: [], generated_at: null, engine_version: '', demo: false, empty: { reason: 'no_run' }, note: '' })).toBe(DEMO_QUEUE);
    const live = { queue: [row(1)], generated_at: 'x', engine_version: 'v', demo: false, note: '' };
    expect(queueForLab(live)).toBe(live);
  });
});
