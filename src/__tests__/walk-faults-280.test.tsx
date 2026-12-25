// @vitest-environment jsdom
/** The 13 Dec walk's faults that have no older test to live in. */
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const jar = new Map<string, string>();
vi.mock('next/headers', () => ({ cookies: async () => ({ get: (name: string) => (jar.has(name) ? { value: jar.get(name) } : undefined) }) }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), usePathname: () => '/updates' }));
vi.mock('@/lib/supabase/server', () => ({ getSessionUser: async () => null, createSupabaseServerClient: async () => null }));
vi.mock('@/components/GoalTargetEditor', () => ({ GoalTargetEditor: () => null }));

import { AppShell } from '@/components/AppShell';
import { BriefingView } from '@/components/briefing/BriefingView';
import { GoalCockpit } from '@/components/GoalCockpit';
import { POST as activation } from '@/app/api/activation/route';
import { computeGoalProgress } from '@/lib/goal';

afterEach(() => {
  cleanup();
  jar.clear();
  vi.unstubAllEnvs();
});

async function signedOut(): Promise<boolean> {
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://example.supabase.co');
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'anon');
  const tree = (await AppShell({ publicPage: true, data: {} as never, children: null })) as unknown as { props: { children: { props: { signedOut?: boolean } }[] } };
  // The frame is one of several children: found by the prop only it takes.
  return tree.props.children.find((child) => child.props.signedOut !== undefined)!.props.signedOut!;
}

describe('the read-only demo on a public page', () => {
  it('keeps the app frame for a demo visitor', async () => {
    jar.set('lyra_demo', '1');
    expect(await signedOut()).toBe(false);
  });

  it('still gives a plain page to someone who is not in the demo', async () => {
    expect(await signedOut()).toBe(true);
  });
});

describe('setup events', () => {
  it('accepts a skipped question', async () => {
    const res = await activation(new Request('http://localhost/api/activation', { method: 'POST', body: JSON.stringify({ event: 'step_skipped', step: 2 }) }) as never);
    expect(res.status).toBe(200);
  });
});

describe('Today with nothing saved', () => {
  it('prints no money figure for capital', () => {
    const goal = computeGoalProgress({ equity: 0, investedBasis: 0, cashAvailable: 0, monthlyContribution: null, targetAmount: null });
    const { container } = render(<GoalCockpit report goal={goal} actions={[]} noHoldings isEmptyState />);
    expect(container.textContent).toContain('Nothing saved yet');
    expect(container.textContent).not.toContain('$0.00');
  });
});

describe('the demo never asks for account preferences', () => {
  it.each([['1', 0], ['', 1]])('lyra_demo=%s asks %i time(s)', (demo, times) => {
    const asked = vi.fn(async (_url: RequestInfo | URL) => new Response('{}', { status: 401 }));
    vi.stubGlobal('fetch', asked);
    document.cookie = demo ? 'lyra_demo=1' : 'lyra_demo=; max-age=0';
    render(<BriefingView briefings={[]} source="none" book={{ mode: 'account', symbols: [] } as never} />);
    expect(asked.mock.calls.filter(([url]) => String(url) === '/api/preferences')).toHaveLength(times);
    document.cookie = 'lyra_demo=; max-age=0';
    vi.unstubAllGlobals();
  });
});
