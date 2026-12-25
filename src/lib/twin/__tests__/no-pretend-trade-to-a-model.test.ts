/**
 * A pretend trade must not change one word a model is given. The same person is read with no practice trades and with
 * many, through each path that hands their profile to a model, and what comes out has to be the same.
 */
import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const world = vi.hoisted(() => ({ tables: {} as Record<string, unknown[]>, asked: [] as string[], given: [] as unknown[] }));

vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: 'reader-1' } } }) },
    from: (table: string) => {
      world.asked.push(table);
      const chain = { select: () => chain, eq: () => chain, order: () => chain, limit: async () => ({ data: world.tables[table] ?? [], error: null }) };
      return chain;
    },
  }),
}));
vi.mock('@/lib/ai/user-context', () => ({ getUserConstraints: async () => ({ riskComfort: 'cautious', maxPositionSizePct: 5, cashAvailable: 10_000, baseCurrency: 'USD' }) }));
vi.mock('@/lib/api/ai-guard', () => ({ guardAiRoute: async (request: Request) => ({ ok: true, authenticated: true, identity: 'reader-1', body: await request.json() }) }));
vi.mock('@/lib/ai/credentials', () => ({ resolveAiCredentials: () => ({ provider: 'openai', apiKey: '', source: 'free_pool' }) }));
vi.mock('@/lib/ai/model', () => ({
  askModel: async (spec: { render: (input: unknown) => unknown }, input: unknown) => {
    world.given.push(spec.render(input));
    return { ok: false, failed: 'check' };
  },
}));

import { POST } from '@/app/api/findings/genui/route';
import { executeTool } from '@/lib/ai/tools/runtime';
import { DEMO_FINDINGS } from '@/lib/findings/demo-findings';
import { loadTwinForModel, loadTwinReflection } from '../repo';

const trades = Array.from({ length: 6 }, (_, at) => ({
  symbol: 'NVDA', entry_price: 100 * (at + 1), quantity: 10,
  entry_time: `2026-12-0${at + 1}T15:00:00Z`, exit_time: `2026-12-0${at + 1}T18:00:00Z`, realised_pnl: at % 2 ? 50 : -50,
  signal_snapshot: { theme: 'Pretend theme', stage: 'crowded', kinds: ['momentum', 'gov-award'] },
}));
const layout = async () => {
  await POST(new NextRequest('https://lyra.test/api/findings/genui', { method: 'POST', body: JSON.stringify({ findingId: DEMO_FINDINGS[0].id }) }));
  return world.given.pop();
};
const PATHS: Array<[string, () => Promise<unknown>]> = [
  ["Ask's profile tool", () => executeTool('portfolio_assistant', 'read_trading_twin')],
  ['the generated view of a finding', layout],
];

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-25T00:00:00Z') });
  world.tables = { watchlist_items: ['AMD', 'MSFT', 'KO', 'PLTR'].map((symbol) => ({ symbol, created_at: '2026-12-01T00:00:00Z' })) };
  world.asked = [];
  world.given = [];
});
afterEach(() => vi.useRealTimers());

const practise = () => {
  world.tables.paper_trades = trades;
  world.tables.paper_accounts = [{ starting_cash: 5_000, currency: 'USD' }];
};

describe('what a model is given about a person', () => {
  it.each(PATHS)('is the same words with and without pretend trades: %s', async (_name, read) => {
    const before = await read();
    expect(before).toBeTruthy();
    practise();
    expect(await read()).toEqual(before);
    expect(world.asked.filter((table) => table.startsWith('paper_'))).toEqual([]);
  });

  it('and these trades do change the profile page, which stays as it was', async () => {
    const before = await loadTwinReflection();
    practise();
    const after = await loadTwinReflection();
    expect(after).not.toEqual(before);
    // The page lists them. A model's copy has no such field to read.
    expect(after?.practiceTrades?.length).toBeGreaterThan(0);
    expect(await loadTwinForModel()).not.toHaveProperty('practiceTrades');
    expect(after?.topSignalKinds.map(({ key }) => key)).toContain('momentum');
  });
});
