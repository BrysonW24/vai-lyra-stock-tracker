/** A retired symbol is never priced - not by the engine read, not by the holdings quote. */
import { describe, expect, it, vi } from 'vitest';
import { buildLiveSignal } from '@/lib/live-signals';
import { isRetired } from '@/lib/retired-symbols';
import { describeHolding } from '@/lib/world/fetch';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';

vi.mock('@/lib/supabase/admin', () => ({ createSupabaseAdminClient: vi.fn(() => null) }));

describe('retired symbols', () => {
  it('are not priced, and the price source is not asked', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    expect(await buildLiveSignal('ANSS')).toBeNull();
    expect(await describeHolding('anss', Date.now(), fetchSpy as unknown as typeof fetch)).toBeNull();
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });

  it('include whatever the database has switched off', async () => {
    const query = { select: () => query, eq: () => query, limit: async () => ({ data: [{ symbol: 'GONE' }], error: null }) };
    vi.mocked(createSupabaseAdminClient).mockReturnValue({ from: () => query } as never);
    expect(await isRetired('gone')).toBe(true);
    expect(await isRetired('NVDA')).toBe(false);
  });
});
