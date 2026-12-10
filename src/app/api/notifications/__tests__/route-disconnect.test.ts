/**
 * DELETE /api/notifications - disconnecting Telegram in settings takes the chat off the account's
 * person record, as STOP does. Audit v2 row 345.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const unlinked: string[] = [];
const updates: Array<{ table: string; payload: Record<string, unknown> }> = [];

vi.mock('@/lib/people/link', () => ({ unlinkChat: vi.fn(async (chat: string) => (unlinked.push(chat), true)) }));
vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: vi.fn(async () => ({
    auth: { getUser: async () => ({ data: { user: { id: 'u1' } } }) },
    from: (table: string) => {
      const chain: Record<string, unknown> = {
        select: () => chain,
        update: (payload: Record<string, unknown>) => (updates.push({ table, payload }), chain),
        upsert: () => Promise.resolve({ error: null }),
        eq: () => chain,
        then: (done: (value: unknown) => unknown) => done({ data: table === 'notification_channels' ? [{ destination: '777' }] : null, error: null }),
      };
      return chain;
    },
  })),
  createSupabaseServiceClient: vi.fn(() => null),
}));

import { DELETE } from '../route';

const del = (channelType: string) => new NextRequest('http://localhost/api/notifications', { method: 'DELETE', body: JSON.stringify({ channelType }) });

describe('disconnecting a channel', () => {
  beforeEach(() => {
    unlinked.length = 0;
    updates.length = 0;
  });

  it('takes a disconnected Telegram chat off the person record', async () => {
    const response = await DELETE(del('telegram'));
    expect((await response.json()).ok).toBe(true);
    expect(unlinked).toEqual(['777']);
    expect(updates[0]).toMatchObject({ table: 'notification_channels', payload: { is_active: false } });
  });

  it('leaves the record alone for a channel that is not a chat', async () => {
    await DELETE(del('slack'));
    expect(unlinked).toEqual([]);
  });
});
