import { beforeEach, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { POST } from '../route';

const upsert = vi.hoisted(() => vi.fn());
vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: 'owner' } } }) },
    from: () => ({ upsert }),
  }),
}));

beforeEach(() => upsert.mockReset().mockResolvedValue({ error: null }));
const post = (body: string) => POST(new NextRequest('http://localhost/api/account/goal', { method: 'POST', body }));

it.each(['{', '{}', 'null', '[]', '{"targetAmount":"12"}', '{"targetAmount":true}', '{"targetAmount":0}', '{"targetAmount":-1}', '{"targetAmount":0.001}', '{"targetAmount":1000000000000.01}'])('rejects %s without writing', async (body) => {
  expect((await post(body)).status).toBe(400);
  expect(upsert).not.toHaveBeenCalled();
});

it.each([0.01, 12.34, 999999999999.99, 1e12, null])('writes and returns %s unchanged', async (amount) => {
  const response = await post(JSON.stringify({ targetAmount: amount }));
  expect(await response.json()).toEqual({ ok: true, targetAmount: amount });
  expect(upsert).toHaveBeenCalledExactlyOnceWith(
    { user_id: 'owner', goal_target_amount: amount }, { onConflict: 'user_id' },
  );
});
