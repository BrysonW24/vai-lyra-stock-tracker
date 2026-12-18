/** AI Ops is the operator's page: FOUNDER_EMAILS only, nothing read for anyone else, and honest when it has nothing to show. */
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const getSessionUser = vi.fn();
const loadRunHistory = vi.fn(async () => ({ scope: 'process' as const, records: [], truncated: false }));
vi.mock('@/lib/supabase/server', () => ({ getSessionUser: () => getSessionUser() }));
vi.mock('@/lib/ai/run-history', async (original) => ({ ...(await original<typeof import('@/lib/ai/run-history')>()), loadRunHistory: () => loadRunHistory() }));

import AiOpsPage from '@/app/ai-ops/page';

const render = async () => renderToStaticMarkup(await AiOpsPage());

beforeEach(() => vi.stubEnv('FOUNDER_EMAILS', 'owner@example.com'));
afterEach(() => {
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

  it('fails closed when FOUNDER_EMAILS is unset', async () => {
    vi.stubEnv('FOUNDER_EMAILS', '');
    getSessionUser.mockResolvedValue({ email: 'owner@example.com' });
    expect(await render()).toContain('Only the owner can open this page.');
  });

  it('tells the founder plainly that there is no run data', async () => {
    getSessionUser.mockResolvedValue({ email: 'Owner@example.com', id: 'u1' });
    const html = await render();
    expect(html).toContain('No run data is available.');
    expect(html).not.toContain('0 runs');
    expect(html).not.toContain('Only the owner');
  });
});
