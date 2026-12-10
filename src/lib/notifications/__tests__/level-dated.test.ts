import { describe, expect, it } from 'vitest';
import { fakeSupabase, type Call } from '@/lib/__tests__/fake-supabase';
import { accountAnswer } from '../telegram-account-replies';

const NOW = new Date('2026-12-07T01:00:00Z');
const run = (answer: (call: Call) => { data?: unknown; error?: { code?: string } | null }) => {
  const db = fakeSupabase(answer);
  const reply = accountAnswer('level', 'NVDA 120', { client: db.client as never, userId: 'u1', base: 'https://x', now: NOW });
  return { db, reply };
};

describe('a level retyped with /level is dated now (row 372)', () => {
  it('sets target_price_set_at so a split before today never rescales it', async () => {
    const { db, reply } = run(() => ({ data: [{ symbol: 'NVDA' }] }));
    await reply;
    const update = db.calls.find((call) => call.op === 'update')!;
    expect(update.payload).toMatchObject({ target_price: 120 });
    expect(typeof (update.payload as Record<string, unknown>).target_price_set_at).toBe('string');
  });

  it('still saves when migration 086 is not applied (the column is absent)', async () => {
    const { db, reply } = run((call) =>
      call.op === 'update' && 'target_price_set_at' in (call.payload as object) ? { error: { code: '42703' } } : { data: [{ symbol: 'NVDA' }] },
    );
    expect(await reply).toContain('your NVDA level is $120.00');
    expect(db.calls.filter((call) => call.op === 'update')).toHaveLength(2);
  });
});
