/** AI Ops is the operator's page: FOUNDER_EMAILS only, nothing of AI Ops read for anyone else, and honest when it has nothing to show. */
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const getSessionUser = vi.fn();
const loadRunHistory = vi.fn(async () => ({ scope: 'process' as const, records: [], truncated: false }));
vi.mock('@/lib/supabase/server', () => ({ getSessionUser: () => getSessionUser() }));
vi.mock('@/lib/ai/run-history', async (original) => ({ ...(await original<typeof import('@/lib/ai/run-history')>()), loadRunHistory: () => loadRunHistory() }));
// The app frame reads cookies and the scan: a plain wrapper here, marked so a test can see the frame,
// that keeps what the page handed it besides its children.
const shellProps: Array<Record<string, unknown>> = [];
const DASHBOARD = { the: 'dashboard data' };
let dashboard: Record<string, unknown> = DASHBOARD;
vi.mock('@/components/AppShell', () => ({
  AppShell: ({ children, ...rest }: { children: React.ReactNode }) => {
    shellProps.push(rest);
    return <div data-app-shell="">{children}</div>;
  },
}));
vi.mock('@/lib/data', () => ({ getDashboardData: async () => dashboard }));

import AiOpsPage from '@/app/ai-ops/page';

const render = async () => renderToStaticMarkup(await AiOpsPage());

beforeEach(() => vi.stubEnv('FOUNDER_EMAILS', 'owner@example.com'));
afterEach(() => {
  dashboard = DASHBOARD;
  vi.unstubAllEnvs();
  loadRunHistory.mockClear();
});

describe('/ai-ops', () => {
  it('shows a signed-in user who is not the owner who may open it, and reads nothing', async () => {
    getSessionUser.mockResolvedValue({ email: 'friend@example.com' });
    const html = await render();
    expect(html).toContain('Only the owner can open this page.');
    expect(html).not.toContain('Sign in with the owner account');
    expect(html).not.toContain('How the AI did');
    expect(loadRunHistory).not.toHaveBeenCalled();
  });

  it('offers a signed-out visitor sign in, and reads nothing', async () => {
    getSessionUser.mockResolvedValue(null);
    const html = await render();
    expect(html).toContain('Sign in with the owner account to see it.');
    expect(html).toContain('href="/auth/login"');
    expect(loadRunHistory).not.toHaveBeenCalled();
  });

  it('offers no sign in on Solo, which has no accounts, and says so', async () => {
    dashboard = { mode: 'solo' };
    getSessionUser.mockResolvedValue(null);
    const html = await render();
    expect(html).toContain('Only the owner can open this page.');
    expect(html).toContain('Solo has no accounts, so it cannot be opened here.');
    expect(html).not.toContain('Sign in');
    expect(html).not.toContain('href="/auth/login"');
    expect(loadRunHistory).not.toHaveBeenCalled();
  });

  it('fails closed when FOUNDER_EMAILS is unset', async () => {
    vi.stubEnv('FOUNDER_EMAILS', '');
    getSessionUser.mockResolvedValue({ email: 'owner@example.com' });
    expect(await render()).toContain('Only the owner can open this page.');
  });

  it('draws the not-the-owner frame as ai-ops-mockup.html does, inside the app frame', async () => {
    getSessionUser.mockResolvedValue(null);
    const html = await render();
    expect(html.startsWith('<div data-app-shell="">')).toBe(true);
    // The lock in a research tile, the line at 16px, the second line small, and Sign in quiet.
    expect(html).toMatch(/class="[^"]*bg-pending-tint[^"]*"[^>]*><svg[^>]*lucide-lock/);
    expect(html).toContain('<p class="text-body font-semibold text-ink">Only the owner can open this page.</p>');
    expect(html).toContain('<p class="text-xs leading-relaxed text-ink-3">Sign in with the owner account to see it.</p>');
    const signIn = html.match(/<a[^>]*href="\/auth\/login"[^>]*>/)![0];
    expect(signIn).toContain('border-line-strong');
    expect(signIn).not.toContain('brand-gradient');
    // The last line names its link for where it goes.
    expect(html).toMatch(/What the AI may and may not do is public: <a[^>]*href="\/transparency"[^>]*>AI system card<\/a>/);
    expect(html).not.toContain('How it works');
  });

  it('hands the app frame only its dashboard data for anyone else, and reads nothing of AI Ops', async () => {
    shellProps.length = 0;
    for (const user of [null, { email: 'friend@example.com' }]) {
      getSessionUser.mockResolvedValue(user);
      await render();
    }
    expect(shellProps).toEqual([{ data: DASHBOARD }, { data: DASHBOARD }]);
    expect(loadRunHistory).not.toHaveBeenCalled();
  });

  it('keeps the frame for a signed-in user who is not the owner, with no sign in', async () => {
    getSessionUser.mockResolvedValue({ email: 'friend@example.com' });
    const html = await render();
    expect(html.startsWith('<div data-app-shell="">')).toBe(true);
    expect(html).toContain('lucide-lock');
    expect(html).not.toContain('href="/auth/login"');
  });

  it('tells the founder plainly that there is no run data', async () => {
    getSessionUser.mockResolvedValue({ email: 'Owner@example.com', id: 'u1' });
    const html = await render();
    expect(html).toContain('No run data is available.');
    expect(html).not.toContain('0 runs');
    expect(html).not.toContain('Only the owner');
  });
});
