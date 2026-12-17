/** A failed read of the fund filings is saved as unknown (null), never as a stage worked out without the funds. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getThemeCompanies } from '@/lib/world-radar';

const funds = vi.hoisted(() => ({ read: vi.fn() }));
vi.mock('@/lib/investor-filings', () => ({ getFundMovesRead: () => funds.read() }));
const symbol = getThemeCompanies()[0].symbol;
vi.mock('@/lib/data', () => ({ getDashboardData: async () => ({ signals: [{ symbol: getThemeCompanies()[0].symbol, score: 61 }] }) }));

import { stateAtAdd } from '@/lib/twin/state-at-add';

beforeEach(() => funds.read.mockReset());

describe('stateAtAdd and the fund filings', () => {
  it('keeps the score but stores stage and backing as unknown when the read failed', async () => {
    funds.read.mockResolvedValue({ moves: [], status: 'failed' });
    expect(await stateAtAdd(symbol)).toEqual({ signalScore: 61, lifecycleStage: null, backingStrength: null });
  });
  it('works the stage out when the read worked, even with no fund moves', async () => {
    funds.read.mockResolvedValue({ moves: [], status: 'read' });
    const state = await stateAtAdd(symbol);
    expect(state.signalScore).toBe(61);
    expect(state.backingStrength).not.toBeNull();
  });
});
