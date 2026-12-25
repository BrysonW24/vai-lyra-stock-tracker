import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { GoalPlan } from '@/lib/goal';

const at = vi.hoisted(() => ({ user: null as { id: string } | null, history: vi.fn() }));
vi.mock('server-only', () => ({}));
vi.mock('@/lib/supabase/server', () => ({ createSupabaseServerClient: async () => ({ auth: { getUser: async () => ({ data: { user: at.user } }) } }) }));
vi.mock('@/lib/market/us-market-history', () => ({ readUsMarketHistory: at.history }));
vi.mock('@/lib/market/us-prices', () => ({ readUsPrices: async () => null }));
// No shared counter here, so the limit is the one kept in memory.
vi.mock('@/lib/cache', () => ({ upstashCommand: async () => null }));
import { resetRateLimits } from '@/lib/ratelimit';
const { readMadeUp } = await import('@/lib/goal-road-read');

const goal: GoalPlan = { kind: 'amount', targetValue: 160_000, targetDate: null, startAmount: 30_000, startDate: '2026-12-01', monthlyAddition: 400, currency: 'AUD' };
beforeEach(() => {
  resetRateLimits();
  at.user = { id: 'reader-1' };
  at.history.mockReset().mockResolvedValue({ firstMonth: '1926-07', moves: Array(1204).fill(1.008) });
});

describe('reading the made-up markets', () => {
  it('answers a signed-in reader, and nobody else', async () => {
    expect(await readMadeUp(goal, 30_000, 0)).toMatchObject({ status: 'nothing', button: 'Add a date' });
    at.user = null;
    at.history.mockClear();
    expect(await readMadeUp(goal, 30_000, 0)).toBeNull();
    expect(at.history).not.toHaveBeenCalled();
  });
  it('says the history was not read', async () => {
    at.history.mockResolvedValue(null);
    expect(await readMadeUp(goal, 30_000, 0)).toBeNull();
  });
  it('stops a reader who asks over and over, without stopping another', async () => {
    const asked = [];
    for (let i = 0; i < 31; i += 1) asked.push(await readMadeUp(goal, 30_000 + i, 0));
    expect(asked.slice(0, 30)).not.toContain('too_many');
    expect(asked[30]).toBe('too_many');
    at.user = { id: 'reader-2' };
    expect(await readMadeUp(goal, 30_000, 0)).not.toBe('too_many');
  });
});
