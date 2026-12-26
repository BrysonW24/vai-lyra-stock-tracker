/** A page of names asks for the retired list once, however many names it has. ANSS is retired by hand. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { cacheGet } = vi.hoisted(() => ({ cacheGet: vi.fn() }));
vi.mock('@/lib/cache', () => ({ cacheGet, cacheSet: vi.fn() }));
vi.mock('@/lib/supabase/admin', () => ({ createSupabaseAdminClient: () => null }));

import { retiredAmong } from '@/lib/retired-symbols';

beforeEach(() => cacheGet.mockReset().mockResolvedValue(['XOFF1']));

describe('retiredAmong', () => {
  it('finds the names retired by hand and the ones switched off, with one read of the list', async () => {
    expect([...(await retiredAmong(['XAAA1', 'ANSS', 'xoff1', 'XBBB1']))]).toEqual(['ANSS', 'xoff1']);
    expect(cacheGet).toHaveBeenCalledTimes(1);
  });

  it('reads nothing for a page with no names', async () => {
    expect((await retiredAmong([])).size).toBe(0);
    expect(cacheGet).not.toHaveBeenCalled();
  });
});
