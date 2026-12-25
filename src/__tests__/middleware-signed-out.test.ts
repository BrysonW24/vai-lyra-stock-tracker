/**
 * Sign out with the real sign-in library, the real middleware and the real sign-out route. Only the network and the
 * browser's cookies are stand-ins. A renewal answered after the press must not sign anyone back in.
 */
import { NextRequest, type NextResponse } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Options = { maxAge?: number };
const jar = vi.hoisted(() => new Map<string, string>());
const keep = (name: string, value: string, options?: Options) => (options?.maxAge === 0 ? jar.delete(name) : jar.set(name, value));
vi.mock('next/headers', () => ({
  cookies: async () => ({ getAll: () => [...jar].map(([name, value]) => ({ name, value })), set: keep }),
}));

import { POST as signOut } from '@/app/auth/signout/route';
import { SIGNED_OUT } from '@/lib/auth/saved-sign-in';
import { middleware } from '../middleware';

const NAME = 'sb-x-auth-token';
const LATER = 4102444800;
const user = { id: 'u1', aud: 'authenticated', user_metadata: { onboarded: true } };
const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
let turn = 0;
const session = (id: string, expires_at: number) => ({
  access_token: `${encode({ alg: 'HS256' })}.${encode({ session_id: id, exp: expires_at })}.sig`,
  refresh_token: `r${(turn += 1)}`, token_type: 'bearer', expires_in: 3600, expires_at, user,
});
const signIn = (id: string, expires_at = LATER) => jar.set(NAME, `base64-${encode(session(id, expires_at))}`);

const PAGE = { accept: 'text/html,application/xhtml+xml,*/*;q=0.8' };
const ask = (path: string, headers: Record<string, string> = PAGE) => middleware(new NextRequest(`https://app.test${path}`, { headers: { ...headers, cookie: [...jar].map((pair) => pair.join('=')).join('; ') } }));
/** Not a page being opened: a screen asking for its figures or its next page, or a browser loading a page ahead. */
const BEHIND: [string, string, Record<string, string>][] = [
  ...['/welcome', '/auth/login', '/portfolio', '/api/holdings'].map((path): [string, string, Record<string, string>] => ['by a screen', path, { accept: '*/*' }]),
  ['ahead by the browser', '/portfolio', { ...PAGE, 'sec-purpose': 'prefetch;prerender' }],
  ['ahead by an older browser', '/portfolio', { ...PAGE, purpose: 'prefetch' }],
];
const arrives = (response: NextResponse) => response.cookies.getAll().forEach(({ name, value, maxAge }) => keep(name, value, { maxAge }));
const seen = (response: NextResponse) => response.headers.get('x-middleware-request-cookie') ?? '';

let renew: () => Promise<Response>;
let asked: string[];
beforeEach(() => {
  jar.clear();
  asked = [];
  vi.useFakeTimers({ now: new Date('2026-12-25T00:00:00Z') });
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://x.supabase.co');
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'anon-key');
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.stubGlobal('fetch', vi.fn((input: string) => {
    const path = String(input).split('/auth/v1/')[1]?.split('?')[0] ?? '';
    asked.push(path);
    if (path === 'token') return renew();
    // The service never hears about the sign-out.
    return path === 'logout' ? new Promise<Response>(() => {}) : Promise.resolve(Response.json(user));
  }));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** A page asks for a renewal, Sign out is pressed, and only then does the renewal land. */
async function pressedWhileRenewing() {
  signIn('first', 1);
  // The press asks for a renewal of its own, which is never answered. The page's is the first.
  const answers: ((response: Response) => void)[] = [];
  renew = () => new Promise((resolve) => answers.push(resolve));
  const page = ask('/portfolio');
  await vi.advanceTimersByTimeAsync(0);
  expect(asked).toEqual(['token']);
  const press = signOut(new Request('https://app.test/auth/signout', { method: 'POST' }));
  // The page waits five seconds at most, so its renewal lands after the press and inside that.
  await vi.advanceTimersByTimeAsync(1_000);
  expect(jar.has(NAME)).toBe(false);
  answers[0](Response.json(session('first', LATER)));
  await vi.advanceTimersByTimeAsync(0);
  arrives(await page);
  await vi.advanceTimersByTimeAsync(6_000);
  await press;
  expect(jar.has(NAME)).toBe(true);
  asked = [];
}

describe('a renewal that lands after Sign out', () => {
  it('opens the welcome page, clears the sign-in and asks the service nothing', async () => {
    await pressedWhileRenewing();
    const page = await ask('/portfolio');
    expect(page.headers.get('location')).toContain('/welcome');
    arrives(page);
    expect(jar.has(NAME)).toBe(false);
    expect(asked).toEqual([]);
  });

  it('reaches no route', async () => {
    await pressedWhileRenewing();
    const route = await ask('/api/holdings');
    expect(route.status).toBe(200);
    expect(seen(route)).toContain(SIGNED_OUT);
    expect(seen(route)).not.toContain(NAME);
  });

  it.each(BEHIND)('a request made %s for %s does not see it and changes nothing saved', async (_by, path, headers) => {
    await pressedWhileRenewing();
    const behind = await ask(path, headers);
    // A page is turned away to the welcome page; anything else goes on without the sign-in.
    if (path === '/portfolio') expect(behind.headers.get('location')).toContain('/welcome');
    else expect(seen(behind)).toContain(SIGNED_OUT);
    expect(seen(behind)).not.toContain(NAME);
    signIn('second');
    const second = jar.get(NAME);
    arrives(behind);
    expect(jar.get(NAME)).toBe(second);
    expect((await ask('/portfolio')).headers.get('location')).toBeNull();
  });

  it('the same when both are saved in parts', async () => {
    await pressedWhileRenewing();
    const inParts = () => {
      const whole = jar.get(NAME) ?? '';
      jar.delete(NAME);
      jar.set(`${NAME}.0`, whole.slice(0, 200)).set(`${NAME}.1`, whole.slice(200));
    };
    inParts();
    const behind = await ask('/auth/login', { accept: '*/*' });
    expect(seen(behind)).not.toContain(NAME);
    signIn('second');
    inParts();
    const second = [...jar];
    arrives(behind);
    expect([...jar]).toEqual(second);
    expect((await ask('/portfolio')).headers.get('location')).toBeNull();
  });

  it('is dropped however often it comes back', async () => {
    await pressedWhileRenewing();
    arrives(await ask('/portfolio'));
    signIn('first');
    expect((await ask('/portfolio')).headers.get('location')).toContain('/welcome');
  });

  it('is dropped when it is saved in parts', async () => {
    await pressedWhileRenewing();
    const whole = jar.get(NAME) ?? '';
    jar.delete(NAME);
    jar.set(`${NAME}.0`, whole.slice(0, 200)).set(`${NAME}.1`, whole.slice(200));
    const page = await ask('/portfolio');
    expect(page.headers.get('location')).toContain('/welcome');
    arrives(page);
    expect([...jar.keys()].filter((name) => name.startsWith('sb-'))).toEqual([]);
  });

  it('leaves the code of a new sign-in still under way, so its email link opens', async () => {
    await pressedWhileRenewing();
    jar.set(`${NAME}-code-verifier`, 'code');
    const link = await ask('/auth/callback?code=c');
    expect(seen(link)).toContain(`${NAME}-code-verifier=code`);
    expect(seen(link)).not.toContain(`${NAME}=`);
    arrives(link);
    expect([jar.get(`${NAME}-code-verifier`), jar.has(NAME)]).toEqual(['code', false]);
  });

  it('is dropped when the service was busy at first and answered a later try', async () => {
    signIn('first', 1);
    let tries = 0;
    renew = async () => ((tries += 1) < 4 ? new Response(null, { status: 503 }) : Response.json(session('first', LATER)));
    const page = ask('/portfolio');
    await vi.advanceTimersByTimeAsync(100);
    expect(tries).toBe(1);
    const press = signOut(new Request('https://app.test/auth/signout', { method: 'POST' }));
    // The press renews for itself too, so it is the busy page's own later try that lands.
    await vi.advanceTimersByTimeAsync(30_000);
    await press;
    arrives(await page);
    expect(tries).toBeGreaterThanOrEqual(4);
    expect(jar.has(NAME)).toBe(true);
    expect((await ask('/portfolio')).headers.get('location')).toContain('/welcome');
  });

  it('does not stand in the way of signing in again', async () => {
    await pressedWhileRenewing();
    signIn('second');
    const page = await ask('/portfolio');
    expect(page.headers.get('location')).toBeNull();
    arrives(page);
    expect(jar.has(NAME)).toBe(true);
    expect(asked).toEqual(['user']);
  });
});

it('leaves a sign-in alone when Sign out was never pressed', async () => {
  signIn('first');
  expect((await ask('/portfolio')).headers.get('location')).toBeNull();
  expect(jar.has(NAME)).toBe(true);
});
