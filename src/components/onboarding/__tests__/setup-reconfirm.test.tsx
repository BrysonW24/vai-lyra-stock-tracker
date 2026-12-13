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
let signedIn: boolean;
vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: async () => ({
    auth: { getUser: async () => ({ data: { user: signedIn ? { id: 'u1' } : null } }) },
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: row, error: readError }) }) }),
      update: (patch: Record<string, unknown>) => {
        updates.push(patch);
        return { eq: async () => ({ error: null }) };
      },
      upsert: async () => ({ error: null }),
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

describe('the dialog', () => {
  const calls: { url: string; method: string; body?: string }[] = [];
  const stub = (answer: unknown) => {
    calls.length = 0;
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      calls.push({ url, method: init?.method ?? 'GET', body: init?.body as string | undefined });
      return new Response(JSON.stringify(init?.method === 'POST' ? { ok: true } : answer));
    });
  };

  it('opens with nothing picked and, on Skip, only marks it and closes', async () => {
    stub({ ask: true, tradedBefore: 'yes' });
    render(<SetupReconfirm />);
    await screen.findByRole('dialog');
    expect(document.querySelectorAll('[aria-pressed="true"]')).toHaveLength(1); // the saved "yes" alone
    fireEvent.click(screen.getByRole('button', { name: 'Skip for now' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(calls.filter((call) => call.method === 'POST').map((call) => call.url)).toEqual(['/api/onboarding/reconfirm']);
  });

  it('saves the five answers, marks it and closes', async () => {
    stub({ ask: true, tradedBefore: 'yes' });
    render(<SetupReconfirm />);
    await screen.findByRole('dialog');
    for (const name of ['Advanced', 'Swing trader', 'Manage risk', 'Weekly', 'Aggressive']) fireEvent.click(screen.getByRole('button', { name }));
    fireEvent.click(screen.getByRole('button', { name: 'Save answers' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    const posts = calls.filter((call) => call.method === 'POST');
    expect(posts.map((call) => call.url)).toEqual(['/api/onboarding', '/api/onboarding/reconfirm']);
    expect(JSON.parse(posts[0]!.body!).profile).toMatchObject({ experienceLevel: 'advanced', riskComfort: 'aggressive' });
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
