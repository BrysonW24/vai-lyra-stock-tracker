import { NextRequest } from 'next/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

const hoisted = vi.hoisted(() => ({ client: null as unknown, signal: vi.fn(async () => ({ score: 71, status: 'strong_setup' })) }));

vi.mock('@/lib/supabase/server', () => ({ createSupabaseServerClient: async () => hoisted.client }));
vi.mock('@/lib/live-signals', () => ({ buildLiveSignal: hoisted.signal }));

import { POST } from '../route';

/** Just enough of the client: one trade of a given age, and an insert that records what it was given. */
function client(tradeAt: string, inserted: Record<string, unknown>[], insertError: { code: string } | null = null) {
  return {
    auth: { getUser: async () => ({ data: { user: { id: 'me' } } }) },
    from: (table: string) => {
      const read = { select: () => read, eq: () => read, maybeSingle: async () => ({ data: { symbol: 'NVDA', created_at: tradeAt }, error: null }) };
      if (table === 'user_trade_logs') return read;
      return {
        insert: (row: Record<string, unknown>) => {
          inserted.push(row);
          return { select: () => ({ single: async () => ({ data: insertError ? null : { ...row, created_at: new Date().toISOString() }, error: insertError }) }) };
        },
      };
    },
  };
}

const post = (body: unknown) => POST(new NextRequest('http://localhost/api/trades/reasons', { method: 'POST', body: JSON.stringify(body) }));
const request = { tradeLogId: 'a', reason: 'Earnings looked strong', engineScore: 99 };

afterEach(() => {
  hoisted.client = null;
  hoisted.signal.mockClear();
});

describe('POST /api/trades/reasons', () => {
  it('records the engine reading itself for a fresh trade, ignoring any the browser sends', async () => {
    const inserted: Record<string, unknown>[] = [];
    hoisted.client = client(new Date().toISOString(), inserted);
    await post(request);
    expect(inserted[0]).toMatchObject({ user_id: 'me', engine_score: 71, engine_status: 'strong_setup' });
  });

  it('records no reading when the trade is more than a day old', async () => {
    const inserted: Record<string, unknown>[] = [];
    hoisted.client = client(new Date(Date.now() - 3 * 86_400_000).toISOString(), inserted);
    await post(request);
    expect(inserted[0]).toMatchObject({ engine_score: null, engine_status: null });
    expect(hoisted.signal).not.toHaveBeenCalled();
  });

  it('keeps the reason on the device when the table is not applied yet, and says so on other errors', async () => {
    hoisted.client = client(new Date().toISOString(), [], { code: 'PGRST205' });
    expect(await (await post(request)).json()).toMatchObject({ ok: true, account: false });
    hoisted.client = client(new Date().toISOString(), [], { code: '42501' });
    expect((await post(request)).status).toBe(500);
  });
});
