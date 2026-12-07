import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { forgetChatPerson, linkIdentity, unlinkChat } from '../link';

const client = (error: { code?: string } | null = null) => {
  const rpc = vi.fn(async () => ({ error }));
  return { rpc };
};

beforeEach(() => vi.stubEnv('ENABLE_PEOPLE_LINKING', 'true'));
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe('linking one person', () => {
  it('links nothing while the switch is off, and still forgets', async () => {
    vi.stubEnv('ENABLE_PEOPLE_LINKING', '');
    const db = client();
    await linkIdentity('telegram', '42', 'user-1', db);
    await forgetChatPerson('42', db);
    expect(db.rpc.mock.calls).toEqual([['forget_chat_person', { p_chat: '42' }]]);
  });

  it('passes the proof to the database, an address in lower case', async () => {
    const db = client();
    await linkIdentity('email', 'A@Example.test', 'user-1', db);
    await forgetChatPerson('42', db);
    expect(db.rpc.mock.calls).toEqual([
      ['link_identity', { p_kind: 'email', p_value: 'a@example.test', p_user: 'user-1' }],
      ['forget_chat_person', { p_chat: '42' }],
    ]);
  });

  it('does nothing, quietly, with no database or no migration', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    await linkIdentity('telegram', '42', null, null);
    await linkIdentity('telegram', '42', null, client({ code: 'PGRST202' }));
    expect(warn).not.toHaveBeenCalled();
  });

  it('never throws, and never logs the value', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    await linkIdentity('telegram', '4242', null, { rpc: () => Promise.reject(new Error('down 4242')) });
    await linkIdentity('telegram', '4242', null, client({ code: '23505' }));
    expect(warn).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(warn.mock.calls)).not.toContain('4242');
  });

  it('unlinks a chat with the switch off, and is quiet where the function is not there yet', async () => {
    vi.stubEnv('ENABLE_PEOPLE_LINKING', '');
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const db = { rpc: vi.fn(async () => ({ data: true, error: null })) };
    expect(await unlinkChat('42', db)).toBe(true);
    expect(db.rpc.mock.calls).toEqual([['unlink_chat', { p_chat: '42' }]]);
    for (const code of ['PGRST202', '42883']) expect(await unlinkChat('42', client({ code }))).toBe(false);
    expect(await unlinkChat('42', null)).toBe(false);
    expect(warn).not.toHaveBeenCalled();
  });

  it('tells the caller of a real failure to unlink, and not of a missing function', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const failed = vi.fn();
    await unlinkChat('42', client({ code: 'PGRST202' }), failed);
    expect(failed).not.toHaveBeenCalled();
    await unlinkChat('42', client({ code: '23503' }), failed);
    await unlinkChat('42', { rpc: () => Promise.reject(new Error('down')) }, failed);
    expect(failed).toHaveBeenCalledTimes(2);
  });
});
