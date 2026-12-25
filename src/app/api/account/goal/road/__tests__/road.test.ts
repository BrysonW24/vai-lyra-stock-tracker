import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const readSavedGoal = vi.fn();
const readGoalRoad = vi.fn();
vi.mock('@/lib/goal-saved', () => ({ readSavedGoal: () => readSavedGoal() }));
vi.mock('@/lib/goal-road-read', () => ({ readGoalRoad: (...sent: unknown[]) => readGoalRoad(...sent) }));
const { POST } = await import('../route');

const goal = { kind: 'amount', targetValue: 250_000, targetDate: '2034-06-30', startAmount: 1, startDate: '2026-12-01', monthlyAddition: 500, additionDay: 1, currency: 'AUD' };
const post = (body: unknown) => POST(new NextRequest('http://localhost/api/account/goal/road', { method: 'POST', body: JSON.stringify(body) }));

beforeEach(() => {
  readSavedGoal.mockReset().mockResolvedValue({ state: 'saved', goal });
  readGoalRoad.mockReset().mockResolvedValue({ status: 'nothing', lines: ['x'], button: 'y' });
});

describe('POST /api/account/goal/road', () => {
  it("answers with the road to the saved goal, whatever the browser's own idea of it", async () => {
    const res = await post({ amountNow: 91_400, currency: 'AUD' });
    expect(await res.json()).toEqual({ ok: true, road: { status: 'nothing', lines: ['x'], button: 'y' } });
    expect(readGoalRoad).toHaveBeenCalledWith(goal, 91_400);
    expect((await post({ amountNow: 1, currency: 'AUD', targetValue: 5 })).status).toBe(400);
  });
  it.each([
    [{ state: 'signed_out' }, 401],
    [{ state: 'none' }, 404],
    [{ state: 'unread' }, 500],
  ])('reads nothing for %j', async (state, status) => {
    readSavedGoal.mockResolvedValue(state);
    expect((await post({ amountNow: 1, currency: 'AUD' })).status).toBe(status);
    expect(readGoalRoad).not.toHaveBeenCalled();
  });
  it('refuses an amount in another currency, and one that makes no sense', async () => {
    expect((await post({ amountNow: 1, currency: 'USD' })).status).toBe(409);
    expect((await post({ amountNow: -1, currency: 'AUD' })).status).toBe(400);
    expect((await post(null)).status).toBe(400);
  });
  it('says so when the market history could not be read', async () => {
    readGoalRoad.mockResolvedValue(null);
    expect((await post({ amountNow: 1, currency: 'AUD' })).status).toBe(502);
    readGoalRoad.mockRejectedValue(new Error('no'));
    expect((await post({ amountNow: 1, currency: 'AUD' })).status).toBe(502);
  });
});
