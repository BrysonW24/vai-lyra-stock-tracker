/** A practice read that never answers ends in the same words as one that failed. The shared alert chat is for a site with no accounts. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const signIn = vi.hoisted(() => ({ answer: (() => new Promise(() => {})) as () => Promise<unknown> }));
vi.mock('@/lib/supabase/server', () => ({
  getSessionUser: async () => null,
  createSupabaseServerClient: async () => ({ auth: { getUser: () => signIn.answer() }, from: () => { throw new Error('nothing may be read before the sign-in is known'); } }),
}));

import { GET as readAccount } from '@/app/api/trading/paper-account/route';
import { GET as readAlerts } from '@/app/api/trading/notifications/route';
import { recordFlag } from '../notifications-store';
import { activeChannels } from '../notify-delivery';
import { alertOwner, getPaperAccountSummaryAuthAware, READ_LIMIT_MS } from '../paper-account-repo';
import { runPaperBotCommand } from '../paper-bot-commands';
import type { AiCreds } from '@/lib/ai/run-agent';

const type = (line: string) => runPaperBotCommand(line, { source: 'none' } as unknown as AiCreds, 'reader-1', 'reader-1');

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('a read that never answers', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://accounts.example');
    signIn.answer = () => new Promise(() => {});
  });

  it('says the account could not be read once the limit has passed', async () => {
    const asked = Promise.all([getPaperAccountSummaryAuthAware(), readAccount(), type('status'), alertOwner({ authenticated: false, identity: 'ip:203.0.113.9' })]);
    await vi.advanceTimersByTimeAsync(READ_LIMIT_MS);
    const [summary, response, typed, owner] = await asked;
    expect(summary).toBeNull();
    expect(response.status).toBe(503);
    expect(typed).toMatchObject({ ok: false, lines: ['Lyra could not read your practice account just now, so try again soon.'] });
    expect(owner).toBe('unread');
  });

  it('leaves no timer running after an answer in time', async () => {
    signIn.answer = async () => ({ data: { user: null }, error: null });
    expect(await getPaperAccountSummaryAuthAware()).toMatchObject({ signedOut: true });
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('the alerts read', () => {
  it.each([
    [{ name: 'AuthUnknownError' }, 503],
    [{ name: 'AuthSessionMissingError', status: 400 }, 401],
  ])('answers %o with %i', async (error, status) => {
    signIn.answer = async () => ({ data: { user: null }, error });
    expect((await readAlerts()).status).toBe(status);
  });
});

describe('the shared alert chat', () => {
  const send = vi.fn(async () => new Response('{}'));
  beforeEach(() => {
    send.mockClear();
    vi.stubGlobal('fetch', send);
    vi.stubEnv('TELEGRAM_BOT_TOKEN', 'test-token');
    vi.stubEnv('TELEGRAM_PAPER_CHAT_ID', 'test-chat');
    vi.stubEnv('SUPABASE_URL', '');
  });

  it('is sent nothing on a site with accounts, and is not named there', async () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://accounts.example');
    recordFlag('reader-1', { kind: 'fill', message: 'Paper filled' });
    expect(send).not.toHaveBeenCalled();
    expect(activeChannels()).toEqual([]);
    expect((await type('channels')).lines).toEqual(['These alerts show in the app only.']);
  });

  it('still works on a site with none', () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', '');
    recordFlag('demo', { kind: 'fill', message: 'Paper filled' });
    expect(send).toHaveBeenCalledTimes(1);
    expect(activeChannels()).toEqual(['telegram']);
  });
});
