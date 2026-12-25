/** The reader's sold shares for Portfolio's return: every sale they have, and a failed read is never "none". */
import { beforeEach, expect, it, vi } from 'vitest';
import { readGoalSales } from '@/lib/goal-colour-read';
import { GET } from '../route';

vi.mock('@/lib/goal-colour-read', () => ({ readGoalSales: vi.fn() }));
const read = vi.mocked(readGoalSales);
beforeEach(() => read.mockReset());

it('gives every sale, however old, and is kept by no cache', async () => {
  const sold = { parcels: [], leftOut: [{ symbol: 'ORCL', currency: 'USD', soldOn: '2004-05-04', shares: 5, reason: 'record' as const }], kept: {} };
  read.mockResolvedValue(sold);
  const answer = await GET();
  expect(await answer.json()).toEqual({ ok: true, sold });
  // The split records are the goal's own, and are not sent.
  read.mockResolvedValue({ ...sold, splits: { ORCL: { splits: [], closes: {} } } });
  expect(await (await GET()).json()).toEqual({ ok: true, sold });
  expect(answer.headers.get('cache-control')).toBe('private, no-store');
  expect(read.mock.calls[0]![2]! < '1950-01-01').toBe(true);
});

it('fails when the sales could not all be read, signed out included', async () => {
  read.mockResolvedValue(null);
  const answer = await GET();
  expect(answer.status).toBe(503);
  expect(await answer.json()).toEqual({ ok: false });
});
