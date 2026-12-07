import { describe, expect, it } from 'vitest';
import { unsubscribeById } from '@/lib/subscribe-store';
import { fakeSupabase, type Call } from '@/lib/__tests__/fake-supabase';

const failed = { data: null, error: { message: 'timeout' } };
const row = { id: 's1', channel: 'email', status: 'active' };

/** The unsubscribe link: only a saved change may be reported as done. */
describe('unsubscribeById when the database fails', () => {
  it.each([
    ['the write', (call: Call) => (call.op === 'update' ? failed : { data: row })],
    ['the read', () => failed],
  ])('answers error when %s fails', async (_what, answer) => {
    const db = fakeSupabase(answer);
    expect(await unsubscribeById(db.client as never, 's1', 'link')).toBe('error');
  });
});
