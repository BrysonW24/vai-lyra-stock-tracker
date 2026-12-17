/** A resubscribe that names no platform keeps the saved one; one that names it writes it. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const rows: Array<Record<string, unknown>> = [];

vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: 'u1' } } }) },
    from: (table: string) => ({
      upsert: (row: Record<string, unknown>) => {
        if (table === 'push_subscriptions') rows.push(row);
        return { select: () => ({ single: async () => ({ data: { id: 1 }, error: null }) }), then: (ok: (v: unknown) => void) => ok({ error: null }) };
      },
    }),
  }),
}));
vi.mock('@/lib/push/server', () => ({ isAllowedPushEndpoint: () => true }));

import { POST } from '../subscribe/route';

const subscribe = (extra: Record<string, unknown>) =>
  POST(new NextRequest('http://localhost/api/push/subscribe', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ subscription: { endpoint: 'https://x', keys: { p256dh: 'a', auth: 'b' } }, ...extra }),
  }));

beforeEach(() => { rows.length = 0; });

describe('POST /api/push/subscribe', () => {
  it('leaves the saved platform alone when none is sent', async () => {
    await subscribe({});
    expect(rows[0]).not.toHaveProperty('platform');
  });
  it('writes the platform when one is sent', async () => {
    await subscribe({ platform: 'ios' });
    expect(rows[0].platform).toBe('ios');
  });
});
