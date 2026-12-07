/** AI Ops is the operator's page: FOUNDER_EMAILS only, and honest when it has nothing to show. */
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const getSessionUser = vi.fn();
vi.mock('@/lib/supabase/server', () => ({ getSessionUser: () => getSessionUser() }));

import AiOpsPage from '@/app/ai-ops/page';

const render = async () => renderToStaticMarkup(await AiOpsPage());

beforeEach(() => vi.stubEnv('FOUNDER_EMAILS', 'owner@example.com'));
afterEach(() => vi.unstubAllEnvs());

describe('/ai-ops', () => {
  it('shows no metrics to a signed-in user who is not a founder', async () => {
    getSessionUser.mockResolvedValue({ email: 'friend@example.com' });
    const html = await render();
    expect(html).toContain('restricted');
    expect(html).not.toContain('Circuit breakers');
  });

  it('fails closed when FOUNDER_EMAILS is unset', async () => {
    vi.stubEnv('FOUNDER_EMAILS', '');
    getSessionUser.mockResolvedValue({ email: 'owner@example.com' });
    expect(await render()).not.toContain('Circuit breakers');
  });

  it('tells the founder plainly that there is no run data', async () => {
    getSessionUser.mockResolvedValue({ email: 'Owner@example.com' });
    const html = await render();
    expect(html).toContain('No run data is available');
    expect(html).not.toContain('0 runs');
  });
});
