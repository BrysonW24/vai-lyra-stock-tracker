// @vitest-environment jsdom
/** Both Sign out buttons with the real browser client: a press clears the saved sign-in whatever the service answers. */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AccountMenu } from '@/components/AccountMenu';
import { AccountHub } from '@/components/account/AccountHub';
import { DEFAULT_PROFILE, loadProfile, saveProfile } from '@/lib/account';
import { forgetOwner, isVisitor } from '@/lib/device-owner';
import { keepDraft, readDraft } from '@/lib/feedback/draft';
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
  forgetOwner();
});
afterEach(async () => {
  cleanup();
  await vi.advanceTimersByTimeAsync(60_000);
  document.cookie = `${NAME}=; path=/; max-age=0`;
  document.cookie = 'lyra_signed_out=; path=/; max-age=0';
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

it.each(['Account', 'the account menu'])('a sign-in that comes back after Sign out in %s belongs to nobody here', async (where) => {
  const part = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const comeBack = (session_id: string) => {
    const session = { access_token: `${part({ alg: 'HS256' })}.${part({ session_id })}.sig`, refresh_token: 'late', expires_at: LATER, user };
    document.cookie = `${NAME}=base64-${part(session)}; path=/`;
    forgetOwner();
  };
  render(where === 'Account' ? <AccountHub /> : <AccountMenu />);
  await wait(100);
  if (where !== 'Account') fireEvent.click(screen.getByLabelText('Account menu'));
  await wait(100);
  comeBack('first');
  expect(isVisitor()).toBe(false);
  answer = TROUBLE[3][1];
  fireEvent.click(screen.getByText('Sign out'));
  await wait(60_000);
  comeBack('first');
  expect(isVisitor()).toBe(true);
  comeBack('second');
  expect(isVisitor()).toBe(false);
});

describe.each(['Account', 'the account menu'])('what else leaves with Sign out in %s', (where) => {
  /** A browser that already shows this person's alerts. */
  const withAlerts = () => {
    const endpoint = 'https://push.example.test/this-browser';
    const unsubscribe = vi.fn(async () => true);
    const register = vi.fn();
    vi.stubGlobal('PushManager', class {});
    vi.stubGlobal('Notification', { permission: 'granted' });
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }));
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: { register, getRegistration: async () => ({ pushManager: { getSubscription: async () => ({ endpoint, unsubscribe }) } }) },
    });
    return { endpoint, unsubscribe, register };
  };
  afterEach(() => void Reflect.deleteProperty(navigator, 'serviceWorker'));

  it.each(TROUBLE)('stops this browser’s alerts when the service %s', async (_what, says) => {
    const { unsubscribe, register } = withAlerts();
    await press(where, says);
    await wait(100);
    expect(unsubscribe).toHaveBeenCalledTimes(1);
    expect(register).not.toHaveBeenCalled();
  });

  it('tells the account to stop sending alerts to this browser only', async () => {
    const { endpoint } = withAlerts();
    await press(where, normal, LATER);
    await wait(100);
    const [url, init] = vi.mocked(fetch).mock.calls.find(([input, sent]) => String(input).includes('/rest/v1/push_subscriptions') && sent?.method === 'PATCH')!;
    const asks = new URL(String(url)).searchParams;
    expect([asks.get('user_id'), asks.get('endpoint')]).toEqual(['eq.u1', `eq.${endpoint}`]);
    expect(new Headers(init!.headers).get('Authorization')).toBe('Bearer a.b.c');
    expect(asked).toContain('logout');
  });

  it.each([['', false], [', and ends it even when that has no answer', true]])('stops them as the signed-in person before the sign-in ends%s', async (_what, silent) => {
    withAlerts();
    const order: string[] = [];
    const plain = vi.mocked(fetch).getMockImplementation()!;
    vi.mocked(fetch).mockImplementation(async (input, init) => {
      const address = String(input);
      if (address.includes('/rest/v1/')) {
        order.push(`${init?.method} ${address.split('/rest/v1/')[1].split('?')[0]} ${new Headers(init?.headers).get('Authorization')}`);
        if (silent) return new Promise<Response>(() => {});
        return init?.method === 'HEAD' ? new Response(null, { headers: { 'content-range': '*/0' } }) : new Response(null, { status: 204 });
      }
      if (address.includes('/logout')) order.push('logout');
      return plain(input, init);
    });
    await press(where, normal, LATER);
    await wait(4_000);
    const all = ['PATCH push_subscriptions', 'HEAD push_subscriptions', 'POST user_alert_preferences'].map((call) => `${call} Bearer a.b.c`);
    expect(order).toEqual([...(silent ? all.slice(0, 1) : all), 'logout']);
  });

  it('takes the AI key and the unsent feedback words, and keeps the rest for the account', async () => {
    window.localStorage.setItem('lyra.account.ai:u1', JSON.stringify({ mode: 'byo', provider: 'openai', apiKey: 'sample', model: 'm' }));
    window.localStorage.setItem('lyra.trade.planned-reason:u1', '{"ABC":"why"}');
    keepDraft({ type: 'idea', message: 'unsent' });
    await press(where, TROUBLE[0][1]);
    expect(JSON.parse(window.localStorage.getItem('lyra.account.ai:u1')!)).toEqual({ mode: 'byo', provider: 'openai', apiKey: '', model: 'm' });
    expect(window.localStorage.getItem('lyra.trade.planned-reason:u1')).toBe('{"ABC":"why"}');
    expect(readDraft().message).toBe('');
  });

  it('keeps nothing typed or saved on the old screen after the press', async () => {
    await press(where, TROUBLE[3][1]);
    keepDraft({ type: 'idea', message: 'typed late' });
    saveProfile({ ...DEFAULT_PROFILE, displayName: 'saved late' });
    expect(readDraft().message).toBe('');
    forgetOwner();
    expect(loadProfile().displayName).not.toBe('saved late');
    expect(JSON.stringify({ ...window.localStorage })).not.toContain('saved late');
  });

  it('a press on the old screen reaches no form until the welcome page is open', async () => {
    await press(where, TROUBLE[3][1]);
    const heard = vi.fn((event: Event) => event.preventDefault());
    const form = document.body.appendChild(document.createElement('form'));
    form.innerHTML = '<input><select><option>a</option></select><button>Save</button>';
    const [input, select, button] = [...form.children];
    for (const type of ['click', 'submit', 'change', 'keydown']) form.addEventListener(type, heard);
    const all = () => {
      fireEvent.click(button);
      fireEvent.submit(form);
      fireEvent.change(select);
      fireEvent.keyDown(input, { key: 'Enter' });
      return heard.mock.calls.length;
    };
    expect(all()).toBe(0);
    forgetOwner();
    // The first press after that is heard as usual, and so is every one after.
    expect(all()).toBeGreaterThanOrEqual(4);
    form.remove();
  });

  it('never lets Back show a page the router kept', async () => {
    const shown = vi.fn();
    await press(where, normal);
    window.addEventListener('popstate', shown);
    window.dispatchEvent(new PopStateEvent('popstate'));
    window.removeEventListener('popstate', shown);
    expect(shown).not.toHaveBeenCalled();
  });
});
