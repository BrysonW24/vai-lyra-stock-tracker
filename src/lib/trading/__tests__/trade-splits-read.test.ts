/** Which kept lists of splits a pretend trade may be worked out from. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const readActions = vi.hoisted(() => vi.fn());
vi.mock('@/lib/market/corporate-actions', () => ({ readActions }));
vi.mock('@/lib/retired-symbols', () => ({ isRetired: async (symbol: string) => symbol === 'GONE' }));

import { readTradeSplits } from '../trade-splits-read';

const NOW = new Date('2026-12-07T16:00:00Z');
const split = { date: '2026-12-07', factor: 10, label: '10-for-1' };
/** The moment each symbol's list had to be read from. */
const from = () => Object.fromEntries(readActions.mock.calls.map(([symbol, , , moment]) => [symbol, new Date(moment as number).toISOString()]));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  readActions.mockReset().mockResolvedValue({ splits: [split] });
});
afterEach(() => vi.useRealTimers());

it('shows a result from a list read since the exchange last opened, each on its own clock', async () => {
  const splitsOf = await readTradeSplits(['NVDA', 'BHP.AX', 'NVDA']);
  expect(from()).toEqual({ NVDA: '2026-12-07T14:30:00.000Z', 'BHP.AX': '2026-12-06T23:00:00.000Z' });
  expect(readActions).toHaveBeenCalledTimes(2);
  expect(splitsOf('NVDA')).toEqual([split]);
});

it('works out a share being sold only from a list read now', async () => {
  await readTradeSplits(['NVDA', 'AMD'], 'NVDA');
  expect(from()).toEqual({ NVDA: NOW.toISOString(), AMD: '2026-12-07T14:30:00.000Z' });
});

it('says not known, never none, for a list that could not be read or a ticker no longer used', async () => {
  const answers: Record<string, unknown> = { NVDA: null, AMD: { splits: [], splitsKnown: false }, TXN: { splits: [] } };
  readActions.mockImplementation(async (symbol: string) => answers[symbol]);
  const splitsOf = await readTradeSplits(['NVDA', 'AMD', 'TXN', 'GONE']);
  expect(['NVDA', 'AMD', 'TXN', 'GONE'].map(splitsOf)).toEqual([null, null, [], null]);
  expect(readActions.mock.calls.map(([symbol]) => symbol)).not.toContain('GONE');
});
