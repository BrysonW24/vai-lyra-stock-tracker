// @vitest-environment jsdom
/** Both Sign out buttons with the real browser client: a press clears the saved sign-in whatever the service answers. */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AccountMenu } from '@/components/AccountMenu';
import { AccountHub } from '@/components/account/AccountHub';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';
import { installMemoryStorage } from '../../../tests/setup/memory-storage';

const push = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({ usePathname: () => '/account', useRouter: () => ({ push, refresh: vi.fn() }) }));

const NAME = 'sb-x-auth-token';
const LATER = 4102444800;
const user = { id: 'u1' };
/** Each test has its own sign-in: the library remembers a renewal that failed. */
let turn = 0;
const save = (expires_at: number) => {
  const session = { access_token: 'a.b.c', refresh_token: `r${turn}`, token_type: 'bearer', expires_in: 3600, expires_at, user };
  document.cookie = `${NAME}=base64-${Buffer.from(JSON.stringify(session)).toString('base64url')}; path=/`;
};
const saved = () => document.cookie.split('; ').filter((part) => part.startsWith('sb-'));

type Answer = (path: string) => Response | Promise<Response>;
const renewed = () => Response.json({ access_token: 'd.e.f', refresh_token: 'new', token_type: 'bearer', expires_in: 3600, expires_at: LATER, user });
const normal: Answer = (path) => (path.includes('/token') ? renewed() : new Response(null, { status: 204 }));
let answer: Answer;
let asked: string[];
beforeEach(() => {
  installMemoryStorage();
  vi.useFakeTimers();
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://x.supabase.co');
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'anon-key');
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  answer = normal;
  asked = [];
  vi.stubGlobal('fetch', vi.fn(async (input: string) => {
    const [, path] = String(input).split('/auth/v1/');
    if (!path) return Response.json({});
    asked.push(path.split('?')[0]);
    return answer(String(input));
  }));
  document.cookie = 'theme=dark; path=/';
  turn += 1;
  save(LATER);
});
afterEach(async () => {
  cleanup();
  await vi.advanceTimersByTimeAsync(60_000);
  document.cookie = `${NAME}=; path=/; max-age=0`;
  push.mockClear();
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
/** Opens the screen signed in, then presses Sign out, by default with the sign-in due for renewal. */
const press = async (where: string, says: Answer, expires = 1) => {
  render(where === 'Account' ? <AccountHub /> : <AccountMenu />);
  await wait(100);
  if (where !== 'Account') fireEvent.click(screen.getByLabelText('Account menu'));
  await wait(100);
  save(expires);
  answer = says;
  asked = [];
  fireEvent.click(screen.getByText('Sign out'));
};

const TROUBLE: [string, Answer][] = [
  ['says too many requests', () => Response.json({ code: 'over_request_rate_limit' }, { status: 429 })],
  ['is down', () => new Response(null, { status: 503 })],
  ['cannot be reached', () => Promise.reject(new TypeError('Failed to fetch'))],
  ['never answers', () => new Promise<Response>(() => {})],
  ['renews it late', (path) => new Promise((resolve) => setTimeout(() => resolve(normal(path)), 3_000))],
];

describe.each(['Account', 'the account menu'])('Sign out in %s', (where) => {
  it.each(TROUBLE)('clears this device at once, and for good, when the service %s', async (_what, says) => {
    await press(where, says);
    expect(saved()).toEqual([]);
    expect(push).toHaveBeenCalledWith('/welcome');
    await wait(60_000);
    expect(saved()).toEqual([]);
    expect(document.cookie).toContain('theme=dark');
  });

  it.each([
    ['', LATER, ['logout']],
    [', renewing first when the sign-in is due', 1, ['token', 'logout']],
  ])('tells the service%s', async (_when, expires, calls) => {
    await press(where, normal, expires);
    await wait(100);
    expect(asked).toEqual(calls);
    expect(saved()).toEqual([]);
  });
});

it('clears this device when a renewal was already on its way', async () => {
  render(<AccountHub />);
  await wait(100);
  save(1);
  answer = TROUBLE[4][1];
  void createSupabaseBrowserClient()!.auth.getSession();
  await wait(100);
  expect(asked).toContain('token');
  fireEvent.click(screen.getByText('Sign out'));
  await wait(60_000);
  expect(saved()).toEqual([]);
});

it('tells the rest of the app that the reader signed out', async () => {
  const heard: string[] = [];
  const { data } = createSupabaseBrowserClient()!.auth.onAuthStateChange((event) => void heard.push(event));
  await press('Account', TROUBLE[3][1]);
  await wait(100);
  data.subscription.unsubscribe();
  expect(heard).toContain('SIGNED_OUT');
});
