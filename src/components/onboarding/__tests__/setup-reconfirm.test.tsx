// @vitest-environment jsdom
/** Row 299: ask once where all five saved answers equal the old pre-selected set. */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SetupReconfirm } from '@/components/onboarding/SetupReconfirm';
import { GET, POST as markAsked } from '@/app/api/onboarding/reconfirm/route';
import { POST as saveSetup } from '@/app/api/onboarding/route';
import { OLD_PRESELECTED } from '@/lib/onboarding';

let path = '/';
vi.mock('next/navigation', () => ({ usePathname: () => path }));

let row: Record<string, unknown> | null;
let readError: { message: string } | null;
let updates: Record<string, unknown>[];
let upserts: { table: string; row: Record<string, unknown> }[];
let saveError: { message: string } | null;
let signedIn: boolean;
vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: async () => ({
    auth: { getUser: async () => ({ data: { user: signedIn ? { id: 'u1' } : null } }) },
    from: (table: string) => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: row, error: readError }) }) }),
      update: (patch: Record<string, unknown>) => {
        updates.push(patch);
        return { eq: async () => ({ error: null }) };
      },
      upsert: async (sent: Record<string, unknown>) => {
        upserts.push({ table, row: sent });
        return { error: table === 'operator_profiles' ? saveError : null };
      },
    }),
  }),
}));

const defaults = {
  experience_level: 'intermediate',
  investing_style: 'mixed',
  primary_goal: 'grow_portfolio',
  preferred_timeframe: 'daily',
  risk_comfort: 'balanced',
  traded_before: null,
  defaults_asked_at: null,
};
const ask = async () => (await GET()).json();

beforeEach(() => {
  row = { ...defaults };
  readError = null;
  updates = [];
  upserts = [];
  saveError = null;
  signedIn = true;
  path = '/';
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('who is asked', () => {
  it('asks an account whose five answers all equal the old defaults', async () => {
    expect(await ask()).toEqual({ ask: true });
  });

  it.each(['experience_level', 'investing_style', 'primary_goal', 'preferred_timeframe', 'risk_comfort'])('leaves alone an account that differs in %s', async (column) => {
    row = { ...defaults, [column]: 'something_else' };
    expect(await ask()).toEqual({ ask: false });
  });

  it('never asks again once asked, and not when the row cannot be read or nobody is signed in', async () => {
    row = { ...defaults, defaults_asked_at: '2026-12-13T00:00:00Z' };
    expect(await ask()).toEqual({ ask: false });
    row = { ...defaults };
    readError = { message: 'column defaults_asked_at does not exist' };
    expect(await ask()).toEqual({ ask: false });
    readError = null;
    signedIn = false;
    expect(await ask()).toEqual({ ask: false });
  });

  it('keeps a saved "traded before", which was never pre-selected', async () => {
    row = { ...defaults, traded_before: 'no' };
    expect(await ask()).toEqual({ ask: true, tradedBefore: 'no' });
  });

  it('marking it writes only the mark, never an answer', async () => {
    await markAsked();
    expect(updates.map((patch) => Object.keys(patch))).toEqual([['defaults_asked_at']]);
  });

  it('five defaults chosen in setup today are a real choice and are marked; other answers are not', async () => {
    const send = (profile: unknown) => saveSetup({ json: async () => ({ profile }) } as never);
    await send(OLD_PRESELECTED);
    expect(updates).toHaveLength(1);
    await send({ ...OLD_PRESELECTED, riskComfort: 'aggressive' });
    expect(updates).toHaveLength(1);
  });
});

describe('"Not sure yet" from this screen, as it is saved', () => {
  const answers = { tradedBefore: 'yes', experienceLevel: 'advanced', investingStyle: 'learning', primaryGoal: 'manage_risk', riskComfort: 'aggressive' };
  const save = async (body: unknown) => saveSetup({ json: async () => body } as never);
  const written = () => upserts.filter(({ table }) => table === 'operator_profiles').map(({ row: sent }) => sent);

  it('empties the time frame in the same write as the answer, on that person\'s own row', async () => {
    expect((await save({ profile: answers, timeframeNotSure: true })).status).toBe(200);
    expect(written()).toHaveLength(1);
    expect(written()[0]).toMatchObject({ user_id: 'u1', investing_style: 'learning', preferred_timeframe: null });
  });

  it('leaves a saved time frame alone when any other screen saves "Not sure yet"', async () => {
    await save({ profile: answers });
    expect(written()[0]).not.toHaveProperty('preferred_timeframe');
  });

  it.each([
    ['a time frame chosen in another tab since this screen opened', { preferred_timeframe: 'weekly' }],
    ['the same five answers, chosen or asked about already', { defaults_asked_at: '2026-12-13T00:00:00Z' }],
  ])('leaves alone %s, and still saves the rest', async (_what, since) => {
    row = { ...defaults, ...since };
    expect((await save({ profile: answers, timeframeNotSure: true })).status).toBe(200);
    expect(written()).toHaveLength(1);
    expect(written()[0]).toMatchObject({ investing_style: 'learning', risk_comfort: 'aggressive' });
    expect(written()[0]).not.toHaveProperty('preferred_timeframe');
  });

  it('writes nothing when what is saved cannot be read', async () => {
    readError = { message: 'down' };
    const res = await save({ profile: answers, timeframeNotSure: true });
    expect([res.status, (await res.json()).ok]).toEqual([500, false]);
    expect([upserts, updates]).toEqual([[], []]);
  });

  it('never empties it beside an answer that names a time, or no answer', async () => {
    await save({ profile: { ...answers, investingStyle: 'swing_trader', preferredTimeframe: 'daily' }, timeframeNotSure: true });
    await save({ profile: { tradedBefore: 'no' }, timeframeNotSure: true });
    expect(written()[0]).toMatchObject({ investing_style: 'swing_trader', preferred_timeframe: 'daily' });
    expect(written()[1]).not.toHaveProperty('preferred_timeframe');
  });

  it('a write that fails is said, and nothing else is written after it', async () => {
    saveError = { message: 'down' };
    const res = await save({ profile: answers, timeframeNotSure: true });
    expect([res.status, (await res.json()).ok]).toEqual([400, false]);
    expect([upserts.length, updates.length]).toEqual([1, 0]);
  });

  it('writes nothing for someone signed out', async () => {
    signedIn = false;
    expect((await save({ profile: answers, timeframeNotSure: true })).status).toBe(401);
    expect(upserts).toEqual([]);
  });
});

describe('the dialog', () => {
  const calls: { url: string; method: string; body?: string }[] = [];
  const stub = (answer: unknown, saves = true) => {
    calls.length = 0;
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      calls.push({ url, method: init?.method ?? 'GET', body: init?.body as string | undefined });
      return new Response(JSON.stringify(init?.method === 'POST' ? { ok: saves } : answer));
    });
  };
  const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
  const posts = () => calls.filter((call) => call.method === 'POST');
  const HOLDS = [/^Years/, /^A few months/, /^Days/, /^Not sure yet/];
  /** Everything but how long they hold. */
  const answerTheRest = () => ['Advanced', 'Manage risk', 'Aggressive'].forEach(press);

  it('opens with nothing picked and, on Skip, only marks it and closes', async () => {
    stub({ ask: true, tradedBefore: 'yes' });
    render(<SetupReconfirm />);
    await screen.findByRole('dialog');
    expect(document.querySelectorAll('[aria-pressed="true"]')).toHaveLength(1); // the saved "yes" alone
    fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(calls.filter((call) => call.method === 'POST').map((call) => call.url)).toEqual(['/api/onboarding/reconfirm']);
  });

  it('asks how long they hold once, in place of style and time frame, and says what is saved without picking it', async () => {
    stub({ ask: true, tradedBefore: 'yes' });
    render(<SetupReconfirm />);
    await screen.findByRole('dialog');
    expect(HOLDS.map((name) => screen.getByRole('button', { name }).getAttribute('aria-pressed'))).toEqual(['false', 'false', 'false', 'false']);
    for (const old of ['Swing trader', 'Mixed', 'Daily', 'Weekly']) expect(screen.queryByRole('button', { name: old })).toBeNull();
    const saved = 'Saved now, until you save a new answer: Mixed, Daily.';
    expect(screen.getByText(saved)).toBeTruthy();
    // Still true once one is tapped: nothing has been sent.
    press(/^Not sure yet/);
    expect(screen.getByText(saved)).toBeTruthy();
    expect(posts()).toEqual([]);
  });

  it.each([
    [/^Years/, 'long_term', 'long_term'],
    [/^A few months/, 'momentum_trader', 'monthly'],
    [/^Days/, 'swing_trader', 'daily'],
  ])('%s saves its own two values, clears nothing, marks it and closes', async (name, investingStyle, preferredTimeframe) => {
    stub({ ask: true, tradedBefore: 'yes' });
    render(<SetupReconfirm />);
    await screen.findByRole('dialog');
    answerTheRest();
    press(name);
    press('Save answers');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(posts().map((call) => call.url)).toEqual(['/api/onboarding', '/api/onboarding/reconfirm']);
    expect(JSON.parse(posts()[0]!.body!)).toEqual({
      profile: { tradedBefore: 'yes', experienceLevel: 'advanced', primaryGoal: 'manage_risk', riskComfort: 'aggressive', investingStyle, preferredTimeframe },
    });
  });

  it('"Not sure yet" asks for the pre-picked time frame to go, even after another picture was tapped first', async () => {
    stub({ ask: true, tradedBefore: 'yes' });
    render(<SetupReconfirm />);
    await screen.findByRole('dialog');
    answerTheRest();
    press(/^Days/);
    press(/^Not sure yet/);
    press('Save answers');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(JSON.parse(posts()[0]!.body!)).toEqual({
      profile: { tradedBefore: 'yes', experienceLevel: 'advanced', primaryGoal: 'manage_risk', riskComfort: 'aggressive', investingStyle: 'learning' },
      timeframeNotSure: true,
    });
  });

  it('a save that fails is said, keeps the answers on the screen, and does not mark it asked', async () => {
    stub({ ask: true, tradedBefore: 'yes' }, false);
    render(<SetupReconfirm />);
    await screen.findByRole('dialog');
    answerTheRest();
    press(/^Not sure yet/);
    press('Save answers');
    expect((await screen.findByRole('alert')).textContent).toContain('Your answers did not save.');
    expect(screen.getByRole('button', { name: /^Not sure yet/ }).getAttribute('aria-pressed')).toBe('true');
    expect(posts().map((call) => call.url)).toEqual(['/api/onboarding']);
  });

  it('stays out of the way when not asked, and on the setup pages', async () => {
    stub({ ask: false });
    const first = render(<SetupReconfirm />);
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(screen.queryByRole('dialog')).toBeNull();
    first.unmount();
    stub({ ask: true });
    path = '/onboarding';
    render(<SetupReconfirm />);
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
