// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildLocalCopy } from '@/lib/account';
import { changeNotNow } from '@/lib/not-now';
import { useNotNow } from '@/lib/use-not-now';
import { installMemoryStorage } from '../../../tests/setup/memory-storage';

vi.mock('@/lib/supabase/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/supabase/client')>()),
  isSupabaseConfigured: () => true,
}));

/** The account's list, kept as the route keeps it. A slow save shows whether two overlap. */
const server = { list: [] as string[], readFails: false, saveFails: false, saving: 0, overlapped: false, saves: 0 };
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

beforeEach(() => {
  installMemoryStorage();
  Object.assign(server, { list: [], readFails: false, saveFails: false, saving: 0, overlapped: false, saves: 0 });
  vi.stubGlobal('fetch', vi.fn(async (_url: string, init?: RequestInit) => {
    if (init?.method !== 'PUT') return server.readFails ? reply({ ok: false }, 500) : reply({ ok: true, profile: { notNow: server.list } });
    server.saves += 1;
    server.overlapped ||= server.saving > 0;
    server.saving += 1;
    await new Promise((done) => setTimeout(done, 5));
    server.saving -= 1;
    if (server.saveFails) return reply({ ok: false }, 500);
    server.list = changeNotNow(server.list, JSON.parse(String(init.body)).notNow);
    return reply({ ok: true });
  }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const open = (account: boolean) => renderHook(({ signedIn }) => useNotNow(signedIn), { initialProps: { signedIn: account } });
const shown = (hook: ReturnType<typeof open>) => [...(hook.result.current.putAway ?? ['not read'])];

describe('Not now on a device', () => {
  it('is remembered on the next visit, asks no server, and goes in the copy the reader can take', () => {
    const first = open(false);
    act(() => first.result.current.notNow('level:NVDA:150'));
    expect(shown(first)).toEqual(['level:NVDA:150']);
    first.unmount();
    expect(shown(open(false))).toEqual(['level:NVDA:150']);
    expect(fetch).not.toHaveBeenCalled();
    expect(buildLocalCopy(window.localStorage).data['lyra.notNow.v1']).toEqual(['level:NVDA:150']);
  });

  it('puts the row back and says so when this browser will not keep it', async () => {
    const hook = open(false);
    vi.spyOn(window.localStorage, 'setItem').mockImplementation(() => {
      throw new Error('full');
    });
    await act(async () => hook.result.current.notNow('setup'));
    expect(shown(hook)).toEqual([]);
    expect(hook.result.current.notKept).toBe(true);
  });
});

describe('Not now in an account', () => {
  it('waits for the account list before saying what is put away, then keeps two quick taps', async () => {
    server.list = ['setup'];
    const hook = open(true);
    expect(hook.result.current.putAway).toBeNull();
    await waitFor(() => expect(shown(hook)).toEqual(['setup']));
    act(() => {
      hook.result.current.notNow('telegram');
      hook.result.current.notNow('level:NVDA:150');
    });
    expect(shown(hook)).toEqual(['setup', 'telegram', 'level:NVDA:150']);
    await waitFor(() => expect(server.list).toEqual(['setup', 'telegram', 'level:NVDA:150']));
    expect(server.overlapped).toBe(false);
    expect(window.localStorage.getItem('lyra.notNow.v1')).toBeNull();
  });

  it('puts a row back when the save fails, and hides nothing when the list cannot be read', async () => {
    Object.assign(server, { readFails: true, saveFails: true });
    const hook = open(true);
    await waitFor(() => expect(shown(hook)).toEqual([]));
    act(() => hook.result.current.notNow('setup'));
    expect(shown(hook)).toEqual(['setup']);
    await waitFor(() => expect(hook.result.current.notKept).toBe(true));
    expect(shown(hook)).toEqual([]);
  });

  it('forgets a fact that stopped being true, so the same fact shows if it comes true again', async () => {
    server.list = ['level:NVDA:150', 'setup'];
    const hook = open(true);
    await waitFor(() => expect(shown(hook)).toHaveLength(2));
    act(() => hook.result.current.settle(['setup', 'telegram']));
    expect(shown(hook)).toEqual(['setup']);
    await waitFor(() => expect(server.list).toEqual(['setup']));
    // Nothing left to forget: no further save.
    act(() => hook.result.current.settle(['setup']));
    await act(async () => {});
    expect(server.saves).toBe(1);
  });

  it('shows everything again when asked, and never carries an account list to the device after signing out', async () => {
    server.list = ['setup', 'telegram'];
    const hook = open(true);
    await waitFor(() => expect(shown(hook)).toHaveLength(2));
    hook.rerender({ signedIn: false });
    expect(shown(hook)).toEqual([]);
    hook.rerender({ signedIn: true });
    await waitFor(() => expect(shown(hook)).toHaveLength(2));
    act(() => hook.result.current.showAgain());
    expect(shown(hook)).toEqual([]);
    await waitFor(() => expect(server.list).toEqual([]));
  });
});
