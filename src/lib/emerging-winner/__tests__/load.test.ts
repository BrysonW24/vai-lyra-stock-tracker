/** A failed ledger read in live mode is "unavailable", never the illustrative queue. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const tables: Record<string, { data: unknown; error: unknown }> = {};
const createSupabaseServerClient = vi.fn();

function query(table: string) {
  const chain: Record<string, unknown> = {
    then: (resolve: (v: unknown) => unknown) => Promise.resolve(tables[table] ?? { data: [], error: null }).then(resolve),
  };
  for (const m of ['select', 'eq', 'order', 'limit']) chain[m] = () => chain;
  return chain;
}

vi.mock('@/lib/supabase/server', () => ({ createSupabaseServerClient: () => createSupabaseServerClient() }));

import { loadEmergingWinnerQueue } from '@/lib/emerging-winner/load';

beforeEach(() => {
  for (const key of Object.keys(tables)) delete tables[key];
  createSupabaseServerClient.mockReset().mockResolvedValue({ from: query });
});

const unavailable = { unavailable: true, demo: false, queue: [] };

describe('loadEmergingWinnerQueue', () => {
  it('is unavailable when the runs read fails', async () => {
    tables.emerging_winner_runs = { data: null, error: { message: 'down' } };
    expect(await loadEmergingWinnerQueue()).toMatchObject(unavailable);
  });

  it('is unavailable when the predictions read fails', async () => {
    tables.emerging_winner_runs = { data: [{ id: 'r1', started_at: 'x', engine_version: 'v' }], error: null };
    tables.emerging_winner_predictions = { data: null, error: { message: 'down' } };
    expect(await loadEmergingWinnerQueue()).toMatchObject(unavailable);
  });

  it('is unavailable when the client throws', async () => {
    createSupabaseServerClient.mockResolvedValue({
      from: () => {
        throw new Error('network');
      },
    });
    expect(await loadEmergingWinnerQueue()).toMatchObject(unavailable);
  });

  it('keeps the labelled demo queue without Supabase', async () => {
    createSupabaseServerClient.mockResolvedValue(null);
    expect(await loadEmergingWinnerQueue()).toMatchObject({ demo: true });
  });
});
