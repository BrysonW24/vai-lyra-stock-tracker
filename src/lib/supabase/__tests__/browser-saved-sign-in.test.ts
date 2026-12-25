// @vitest-environment jsdom
/** The real sign-in library in a tab woken after its sign-in ran out: a busy service does not sign the reader out. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SIGNED_OUT } from '@/lib/auth/saved-sign-in';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';

const NAME = 'sb-x-auth-token';
const saved = () => document.cookie.split('; ').find((part) => part.startsWith(`${NAME}=`))?.slice(NAME.length + 1) ?? '';
const answers = (status: number, code: string) =>
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({ code, message: 'no' }, { status, headers: { 'x-supabase-api-version': '2024-01-01' } })));

/** Each test has its own sign-in: the library remembers a renewal that failed. */
let turn = 0;
let due = '';
beforeEach(() => {
  vi.useFakeTimers();
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://x.supabase.co');
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'anon-key');
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  turn += 1;
  due = `base64-${Buffer.from(JSON.stringify({ access_token: 'a.b.c', refresh_token: `r${turn}`, token_type: 'bearer', expires_in: 3600, expires_at: 1, user: { id: 'u1' } })).toString('base64url')}`;
  document.cookie = `${NAME}=${due}; path=/`;
});
afterEach(async () => {
  // The one client is shared by every test here, so its last tries end before the next one starts.
  await createSupabaseBrowserClient()!.auth.stopAutoRefresh();
  await vi.advanceTimersByTimeAsync(60_000);
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** Long enough for the library to stop trying again. */
const settle = async <T,>(work: Promise<T>): Promise<T> => {
  await vi.advanceTimersByTimeAsync(60_000);
  return work;
};

it('keeps the saved sign-in when a renewal is told too many requests', async () => {
  answers(429, 'over_request_rate_limit');
  await settle(createSupabaseBrowserClient()!.auth.getSession());
  expect(fetch).toHaveBeenCalled();
  expect(saved()).toBe(due);
});

it('still empties a sign-in the service clearly refuses', async () => {
  answers(400, 'refresh_token_not_found');
  await settle(createSupabaseBrowserClient()!.auth.getSession());
  expect(saved()).toBe('');
});

it('still says too many requests to someone signing in', async () => {
  answers(429, 'over_request_rate_limit');
  const { error } = await settle(createSupabaseBrowserClient()!.auth.signInWithPassword({ email: 'reader@example.com', password: 'x' }));
  expect(error?.status).toBe(429);
});

describe('after Sign out', () => {
  const part = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const signIn = (session_id: string, expires_at = 4102444800) => ({
    access_token: `${part({ alg: 'HS256' })}.${part({ session_id, exp: expires_at })}.sig`,
    refresh_token: `s${turn}`, token_type: 'bearer', expires_in: 3600, expires_at, user: { id: 'u1' },
  });
  const save = (value: string, name = NAME) => { document.cookie = `${name}=${value}; path=/`; };
  const whole = (session: object) => `base64-${part(session)}`;
  const names = () => document.cookie.split('; ').map((one) => one.split('=')[0]).filter((name) => name.startsWith('sb-'));

  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>(() => {})));
    save('first', SIGNED_OUT);
  });
  afterEach(() => {
    for (const name of [SIGNED_OUT, ...names()]) document.cookie = `${name}=; path=/; max-age=0`;
  });

  it('a page still open has no sign-in to use, and none stays saved', async () => {
    save(whole(signIn('first')));
    const { data } = await settle(createSupabaseBrowserClient()!.auth.getSession());
    expect(data.session).toBeNull();
    expect(names()).toEqual([]);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('the same when it is saved in parts, and the code of a new sign-in stays', async () => {
    const value = whole(signIn('first'));
    document.cookie = `${NAME}=; path=/; max-age=0`;
    save(value.slice(0, 150), `${NAME}.0`);
    save(value.slice(150), `${NAME}.1`);
    save('code', `${NAME}-code-verifier`);
    expect((await settle(createSupabaseBrowserClient()!.auth.getSession())).data.session).toBeNull();
    expect(names()).toEqual([`${NAME}-code-verifier`]);
  });

  it('one that has run out is not renewed', async () => {
    save(whole(signIn('first', 1)));
    expect((await settle(createSupabaseBrowserClient()!.auth.getSession())).data.session).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
    expect(names()).toEqual([]);
  });

  it('a second tab, open since before it, has none to use either', async () => {
    document.cookie = `${SIGNED_OUT}=; path=/; max-age=0`;
    const old = whole(signIn('first'));
    save(old);
    const tab = createSupabaseBrowserClient()!;
    expect((await settle(tab.auth.getSession())).data.session?.user.id).toBe('u1');
    // The other tab signs out, and the old one comes back.
    save('first', SIGNED_OUT);
    save(old);
    expect((await settle(tab.auth.getSession())).data.session).toBeNull();
    expect(names()).toEqual([]);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('a renewal of it that lands late is not kept', async () => {
    document.cookie = `${SIGNED_OUT}=; path=/; max-age=0`;
    save(whole(signIn('first', 1)));
    let land: (response: Response) => void = () => {};
    vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>((resolve) => { land = resolve; })));
    const asked = createSupabaseBrowserClient()!.auth.getSession();
    await vi.advanceTimersByTimeAsync(0);
    expect(fetch).toHaveBeenCalledTimes(1);
    save('first', SIGNED_OUT);
    document.cookie = `${NAME}=; path=/; max-age=0`;
    land(Response.json(signIn('first')));
    await settle(asked);
    expect(names()).toEqual([]);
  });

  it('a new sign-in is kept and used', async () => {
    const next = whole(signIn('second'));
    save(next);
    expect((await settle(createSupabaseBrowserClient()!.auth.getSession())).data.session?.user.id).toBe('u1');
    expect(saved()).toBe(next);
  });

  it('a new sign-in saved in parts is kept and used', async () => {
    const next = whole(signIn('second'));
    document.cookie = `${NAME}=; path=/; max-age=0`;
    save(next.slice(0, 150), `${NAME}.0`);
    save(next.slice(150), `${NAME}.1`);
    expect((await settle(createSupabaseBrowserClient()!.auth.getSession())).data.session?.user.id).toBe('u1');
    expect(names()).toEqual([`${NAME}.0`, `${NAME}.1`]);
  });
});
