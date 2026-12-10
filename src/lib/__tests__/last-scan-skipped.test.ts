/** Row 382: a run the market-hours guard skipped is not the last scan. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

type Result = { data: unknown; error: unknown };
const tables: Record<string, Result> = {};
let userResult: { data: { user: { id: string } | null }; error: unknown };

function query(table: string) {
  const result = () => tables[table] ?? { data: [], error: null };
  const chain: Record<string, unknown> = {
    then: (resolve: (value: Result) => unknown, reject?: (reason: unknown) => unknown) =>
      Promise.resolve(result()).then(resolve, reject),
  };
  for (const method of ['select', 'eq', 'in', 'order', 'limit']) chain[method] = () => chain;
  return chain;
}

const createSupabaseServerClient = vi.fn();
vi.mock('@/lib/supabase/server', () => ({ createSupabaseServerClient: () => createSupabaseServerClient() }));
vi.mock('@/lib/live-signals', () => ({ applyLiveSignals: async (signals: unknown) => signals }));
const lookupMarketQuote = vi.fn();
const readActions = vi.fn(async (_symbol: string): Promise<unknown> => ({ splits: [] }));
vi.mock('@/lib/market/corporate-actions', () => ({ readHoldingActions: async () => ({}), readActions: (symbol: string) => readActions(symbol) }));
vi.mock('@/lib/market/quote', () => ({ lookupMarketQuote: (symbol: string) => lookupMarketQuote(symbol) }));

import { getDashboardData } from '@/lib/data';


const run = (status: string, startedAt: string, scanned: number) => ({ job_name: 'hourly_stock_scanner', timeframe: '1h', status, started_at: startedAt, finished_at: startedAt, tickers_scanned: scanned, candles_saved: 0, indicators_saved: 0, signals_created: 0, alerts_sent: 0, error_message: null });

beforeEach(() => {
  for (const key of Object.keys(tables)) delete tables[key];
  userResult = { data: { user: { id: 'u1' } }, error: null };
  createSupabaseServerClient.mockReset().mockResolvedValue({ auth: { getUser: async () => userResult }, from: (table: string) => query(table) });
  lookupMarketQuote.mockReset().mockResolvedValue({ valid: false, price: null, currency: null });
});

describe('the last scan', () => {
  it('is the newest run that scanned, not a skipped night', async () => {
    tables.stock_scanner_runs = { data: [run('skipped', '2026-12-10T21:00:00Z', 0), run('success', '2026-12-10T19:00:00Z', 99)], error: null };
    const data = await getDashboardData();
    expect(data.latestRun.status).toBe('success');
    expect(data.latestRun.tickersScanned).toBe(99);
  });
});
