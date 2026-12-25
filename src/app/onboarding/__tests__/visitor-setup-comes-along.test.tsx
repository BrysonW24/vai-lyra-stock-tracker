// @vitest-environment jsdom
/**
 * A setup begun in Look around and not finished comes along to the first account made in this browser. It opens on the
 * answers it has, and nothing reaches the account before the reader says so. Anywhere else setup starts fresh.
 */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { loadProfile } from '@/lib/account';
import { forgetOwner } from '@/lib/device-owner';
import { loadOnboardingProgress } from '@/lib/onboarding-progress';
import { loadOnboardingSummary } from '@/lib/onboarding-summary';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

const updateUser = vi.hoisted(() => vi.fn(async () => ({ error: null })));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));
vi.mock('@/lib/supabase/client', () => ({
  isSupabaseConfigured: () => true,
  createSupabaseBrowserClient: () => ({
    auth: { updateUser, getSession: async () => ({ data: { session: /sb-x-auth-token=./.test(document.cookie) ? { user: { user_metadata: {} } } : null } }) },
  }),
}));

import OnboardingPage from '@/app/onboarding/page';
import { SimpleSetup } from '@/components/simple/SimpleSetup';

/** What the account says it holds. */
let held: () => Response | Promise<Response>;
/** Everything sent since the page was opened. */
let sent: string[];
let profileSent: Record<string, unknown> | undefined;
const none = () => Response.json({ ok: true, profile: null, baseCurrency: null });

/** The page opened by this account, or in Look around. */
const open = (id: string | null) => {
  cleanup();
  document.cookie = id
    ? `sb-x-auth-token=base64-${Buffer.from(JSON.stringify({ user: { id, email: `${id}@example.test` } })).toString('base64url')}; path=/`
    : 'sb-x-auth-token=; path=/; max-age=0';
  document.cookie = id ? 'lyra_demo=; path=/; max-age=0' : 'lyra_demo=1; path=/';
  forgetOwner();
  sent = [];
  render(<OnboardingPage />);
};
const question = (name: RegExp) => screen.findByRole('heading', { name });
const FIRST = /How experienced are you\?/;
const page = () => document.body.textContent?.replace(/\u00a0/g, ' ') ?? '';
/** Two answers in Look around, then the reader leaves. */
const begin = async () => {
  open(null);
  await question(FIRST);
  fireEvent.click(screen.getByRole('radio', { name: /Advanced/ }));
  await question(/What is your style\?/);
  fireEvent.click(screen.getByRole('radio', { name: /Swing trader/ }));
  await question(/What matters most\?/);
};

beforeEach(() => {
  installMemoryStorage();
  held = none;
  sent = [];
  profileSent = undefined;
  updateUser.mockClear();
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://x.supabase.co');
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  window.matchMedia = ((query: string) => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (init?.method && init.method !== 'GET') sent.push(`${init.method} ${url}`);
    if (url === '/api/onboarding' && init?.body) profileSent = JSON.parse(String(init.body)).profile;
    if (url === '/api/onboarding' && !init?.body) return held();
    return Response.json({ ok: true, held: [], skipped: [], added: [], alreadyHeld: [] });
  });
  window.history.replaceState(null, '', '/onboarding');
});
afterEach(() => {
  cleanup();
  for (const name of ['sb-x-auth-token', 'lyra_demo', 'lyra_onboarded', 'lyra_signed_out']) document.cookie = `${name}=; path=/; max-age=0`;
  forgetOwner();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it('shows the answers it has, saves nothing, and carries on where it was left', async () => {
  await begin();
  open('new');
  expect(await screen.findByRole('heading', { name: 'Set up Lyra' })).toBeTruthy();
  expect(page()).toMatch(/About you\s*Advanced, Swing trader\s*Started/);
  expect([sent, updateUser.mock.calls, loadOnboardingSummary(), loadProfile().displayName]).toEqual([[], [], null, '']);
  // Two of nine are answered, so seven are asked now. The part begun says how many of its own are left.
  expect(page()).toContain('7 short questions now');
  expect(page()).toMatch(/About you\s*3 questions/);
  fireEvent.click(screen.getByRole('button', { name: 'Answer 7 questions' }));
  await question(/What matters most\?/);
  expect(screen.getByRole('progressbar', { name: 'Question' }).getAttribute('aria-valuetext')).toBe('Question 3 of 9');
  // From here it is the account's own, and a reload opens the question.
  await waitFor(() => expect(loadOnboardingProgress()?.state.profile).toMatchObject({ experienceLevel: 'advanced', investingStyle: 'swing_trader' }));
  open('new');
  await question(/What matters most\?/);
  expect(sent).toEqual([]);
});

it.each([
  ['no Back', [], 3, '7 of 9', ['About you', 'Your markets']],
  ['one Back, to company sizes', [/Which company sizes\?/], 4, '6 of 9', ['About you']],
  ['two, into the questions about the reader', [/Which company sizes\?/, /How much risk\?/], 5, '5 of 9', []],
  ['three', [/Which company sizes\?/, /How much risk\?/, /Your timeframe\?/], 6, '4 of 9', []],
])('after %s, the rows add up to the button, and only a part not asked again says Have it', async (_, backs, asked, opensAt, had) => {
  await begin();
  for (const [choice, next] of [[/Manage risk/, /Your timeframe\?/], [/Weekly/, /How much risk\?/], [/^Balanced/, /Which company sizes\?/]] as const) {
    fireEvent.click(screen.getByRole('radio', { name: choice }));
    await question(next);
  }
  fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
  await question(/What will you watch\?/);
  for (const to of backs) {
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    await question(to);
  }

  open('new');
  const button = await screen.findByRole('button', { name: `Answer ${asked} questions` });
  const rows = (card: string) => [...screen.getByRole('region', { name: card }).querySelectorAll('li')].map((row) => row.textContent ?? '');
  expect(rows('Still to ask').reduce((sum, row) => sum + Number(row.match(/(\d+) questions?/)?.[1] ?? 0), 0)).toBe(asked);
  expect(rows('From your look around').filter((row) => row.includes('Have it')).map((row) => ['About you', 'Your markets'].find((name) => row.startsWith(name)))).toEqual(had);
  fireEvent.click(button);
  await waitFor(() => expect(screen.getByRole('progressbar', { name: 'Question' }).getAttribute('aria-valuetext')).toBe(`Question ${opensAt}`));
});

const skip = async () => {
  open('new');
  fireEvent.click(await screen.findByRole('button', { name: 'Skip for now' }));
  await waitFor(() => expect(updateUser).toHaveBeenCalled());
};

it('"Skip for now" saves About you when all of it was answered', async () => {
  await begin();
  for (const [choice, next] of [[/Manage risk/, /Your timeframe\?/], [/Weekly/, /How much risk\?/], [/^Balanced/, /Which company sizes\?/]] as const) {
    fireEvent.click(screen.getByRole('radio', { name: choice }));
    await question(next);
  }
  await skip();
  const answers = { experienceLevel: 'advanced', investingStyle: 'swing_trader', primaryGoal: 'manage_risk', preferredTimeframe: 'weekly', riskComfort: 'balanced' };
  expect(profileSent).toMatchObject(answers);
  expect(loadOnboardingSummary()?.profile).toMatchObject(answers);
  expect(loadOnboardingSummary()?.skipped).not.toContain('profile');
});

it('"Skip for now" leaves About you waiting on Home when only some of it was answered', async () => {
  await begin();
  await skip();
  expect(loadOnboardingSummary()?.skipped).toContain('profile');
  expect(profileSent ?? {}).not.toHaveProperty('investingStyle');
});

it('does not list holdings for someone new to this, who is never asked what they own', async () => {
  open(null);
  await question(FIRST);
  fireEvent.click(screen.getByRole('radio', { name: /New to this/ }));
  await question(/What is your style\?/);
  open('new');
  expect(await screen.findByRole('heading', { name: 'Set up Lyra' })).toBeTruthy();
  expect(page()).toContain('New to this');
  expect(page()).not.toContain('Your holdings');
  // Four more about the reader, the markets, the names and the alerts.
  expect(page()).toContain('7 short questions now');
  // On the first of the six parts: the bar counts the part being answered.
  expect(screen.getByRole('progressbar', { name: 'Setup' }).getAttribute('aria-valuetext')).toBe('Step 1 of 6');
  fireEvent.click(screen.getByRole('button', { name: 'Answer 7 questions' }));
  await question(/What is your style\?/);
  expect(screen.getByRole('progressbar', { name: 'Question' }).getAttribute('aria-valuetext')).toBe('Question 2 of 8');
});

it('starts fresh on an account that already has a setup', async () => {
  await begin();
  held = () => Response.json({ ok: true, profile: { experienceLevel: 'beginner' } });
  open('new');
  await question(FIRST);
  expect(page()).not.toContain('From your look around');
  expect(JSON.stringify({ ...window.localStorage })).not.toContain('swing_trader');
});

it.each<[string, () => Response | Promise<Response>]>([
  ['answers with a fault', () => Response.json({ ok: false }, { status: 500 })],
  ['cannot be reached', () => Promise.reject(new TypeError('Failed to fetch'))],
])('starts fresh when the account %s', async (_, says) => {
  await begin();
  held = says;
  open('new');
  await question(FIRST);
});

it('starts fresh when another account was used in this browser first', async () => {
  open('other');
  await question(FIRST);
  await begin();
  open('new');
  await question(FIRST);
  expect(page()).not.toContain('From your look around');
});

it('is nothing to bring when no question was answered', async () => {
  open(null);
  await question(FIRST);
  open('new');
  await question(FIRST);
});

it('is still the visitor’s own when they come back to Look around', async () => {
  await begin();
  open(null);
  await question(/What matters most\?/);
});

it('Home’s "Set up Lyra" opens it where the visitor left off', async () => {
  await begin();
  cleanup();
  render(<SimpleSetup visitor status={{ signedIn: false, hasPortfolio: false, hasWatchlist: false, profileComplete: false, hasNotifications: false }} />);
  const link = await screen.findByText('Set up Lyra');
  expect(link.getAttribute('href')).toBe('/onboarding');
  window.history.replaceState(null, '', link.getAttribute('href'));
  open(null);
  await question(/What matters most\?/);
});
