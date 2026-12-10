// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

const save = vi.fn(() => Promise.resolve(new Response('{}')));
let session: unknown = null;
vi.mock('@/lib/account-save', () => ({ accountSave: (...args: unknown[]) => (save as (...a: unknown[]) => Promise<Response>)(...args) }));
vi.mock('@/lib/supabase/client', () => ({ createSupabaseBrowserClient: () => ({ auth: { getSession: async () => ({ data: { session } }) } }) }));

beforeEach(() => {
  save.mockClear();
  vi.resetModules();
});

describe('interaction capture (row 513)', () => {
  it('sends nothing from a signed-out browser', async () => {
    session = null;
    const { captureInteraction } = await import('../capture');
    captureInteraction({ eventType: 'ticker_open', entityType: 'ticker', entityId: 'NVDA' });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(save).not.toHaveBeenCalled();
  });

  it('sends once for a signed-in one', async () => {
    session = { user: { id: 'u1' } };
    const { captureInteraction } = await import('../capture');
    captureInteraction({ eventType: 'ticker_open', entityType: 'ticker', entityId: 'NVDA' });
    captureInteraction({ eventType: 'ticker_open', entityType: 'ticker', entityId: 'NVDA' });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(save).toHaveBeenCalledTimes(1);
  });
});
