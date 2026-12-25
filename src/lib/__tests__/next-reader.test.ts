/** What Next for you reads for an account: a read that fails says nothing, and never "no". */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const at = vi.hoisted(() => ({ user: null as { id: string } | null, cookie: undefined as string | undefined, setup: {} as object, sent: {} as object, broken: false }));
vi.mock('server-only', () => ({}));
vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => (at.cookie === undefined ? undefined : { value: at.cookie }) }) }));
vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: async () => {
    if (at.broken) throw new Error('down');
    const chain = { select: () => chain, eq: () => chain, maybeSingle: async () => at.setup };
    return { auth: { getUser: async () => ({ data: { user: at.user } }) }, from: () => chain };
  },
}));
vi.mock('@/lib/messaging/centre', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/messaging/centre')>()), readSentMessages: async () => at.sent }));

import { getNextReader } from '@/lib/next-reader';

const message = (outcome: string) => ({ status: 'ok', messages: [{ id: 'm1', at: '2026-12-23T09:01:00Z', outcome, channels: ['telegram'] }] });

beforeEach(() => Object.assign(at, { user: { id: 'u1' }, cookie: 'abc.def', setup: { data: { operator_profile_completed: true }, error: null }, sent: { status: 'ok', messages: [] }, broken: false }));

describe('what Next for you reads', () => {
  it('an account with everything read', async () => {
    const known = await getNextReader();
    expect(known).toMatchObject({ away: ['abc', 'def'], setupDone: true, failedMessage: 'none' });
    expect(known.reader).not.toContain('u1');
    at.user = { id: 'u2' };
    expect((await getNextReader()).reader).not.toBe(known.reader);
  });

  it('a message Telegram refused is failed; one never confirmed is not called that', async () => {
    at.sent = message('failed');
    expect((await getNextReader()).failedMessage).toEqual({ id: 'm1', at: '2026-12-23T09:01:00Z' });
    at.sent = message('unconfirmed');
    expect((await getNextReader()).failedMessage).toBe('none');
  });

  it('a failed read is unknown, one by one or all at once', async () => {
    at.setup = { data: null, error: { code: 'x' } };
    at.sent = { status: 'unavailable' };
    expect(await getNextReader()).toMatchObject({ setupDone: null, failedMessage: null });
    at.broken = true;
    expect(await getNextReader()).toEqual({ reader: 'device', away: ['abc', 'def'], setupDone: null, failedMessage: null });
  });

  it('nobody signed in: this device, and only marks are taken from the cookie', async () => {
    at.user = null;
    at.cookie = 'abc.<b>.NVDA.def';
    expect(await getNextReader()).toEqual({ reader: 'device', away: ['abc', 'def'], setupDone: null, failedMessage: null });
  });
});
