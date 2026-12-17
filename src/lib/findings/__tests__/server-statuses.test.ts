/**
 * The saved statuses (dismissals, promotions) are read separately from the findings. A failed read is
 * said, not swallowed: without it a dismissed finding comes back looking new. A table that is not
 * there yet (an un-migrated database) just means there are no saved statuses.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const createSupabaseServerClient = vi.fn();
vi.mock('@/lib/supabase/server', () => ({ createSupabaseServerClient: () => createSupabaseServerClient() }));

import { getLiveFindings } from '@/lib/findings/server';

const EVENT = { id: 'evt-1', type: 'signal_alert', title: 'NVDA setup firming', body: 'RSI reset.', symbol: 'NVDA', relevance_score: 80, created_at: '2026-12-16T09:00:00Z' };

function client(statuses: { data: unknown; error: unknown }) {
  const reply = (table: string) => (table === 'findings' ? statuses : { data: [EVENT], error: null });
  return {
    auth: { getUser: async () => ({ data: { user: { id: 'u1' } }, error: null }) },
    from: (table: string) => {
      const chain: Record<string, unknown> = { then: (r: (v: unknown) => unknown) => Promise.resolve(reply(table)).then(r) };
      for (const m of ['select', 'order', 'limit']) chain[m] = () => chain;
      return chain;
    },
  };
}

beforeEach(() => createSupabaseServerClient.mockReset());

describe('getLiveFindings and the saved statuses', () => {
  it('says the statuses could not be loaded when that read fails, and still shows the findings', async () => {
    createSupabaseServerClient.mockResolvedValue(client({ data: null, error: { message: 'timeout', code: '57014' } }));
    const live = await getLiveFindings();
    expect(live.statusesUnavailable).toBe(true);
    expect(live.unavailable).toBe(false);
    expect(live.findings.map((f) => f.symbol)).toEqual(['NVDA']);
  });

  it('applies the saved statuses when they load: a dismissed finding stays gone', async () => {
    createSupabaseServerClient.mockResolvedValue(client({ data: [{ finding_key: 'evt-1', state: null, dismissed_at: '2026-12-16T10:00:00Z' }], error: null }));
    expect(await getLiveFindings()).toEqual({ findings: [], unavailable: false });
  });

  it('treats a statuses table that does not exist yet as no saved statuses', async () => {
    createSupabaseServerClient.mockResolvedValue(client({ data: null, error: { message: 'relation does not exist', code: '42P01' } }));
    const live = await getLiveFindings();
    expect(live.statusesUnavailable).toBeUndefined();
    expect(live.findings).toHaveLength(1);
  });
});
