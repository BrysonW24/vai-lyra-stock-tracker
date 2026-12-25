import { beforeEach, describe, expect, it, vi } from 'vitest';

const got = vi.hoisted(() => ({ row: {} as Record<string, unknown>, history: vi.fn(), risk: vi.fn() }));
vi.mock('@/lib/data', () => ({ getDashboardData: async () => ({ signals: [got.row] }) }));
vi.mock('@/lib/signal-history', () => ({ readSignalHistory: got.history }));
vi.mock('../paper-risk', () => ({ readPaperRisk: got.risk }));

import { readPracticeEvidence } from '../practice-evidence';

const NOW = new Date('2026-12-24T12:00:00Z');
const RISK = { fact: 'Its biggest fall in the past year was 23%.', from: 'Yahoo' };

beforeEach(() => {
  vi.clearAllMocks();
  got.row = { symbol: 'NVDA', status: 'strong_setup', score: 80, scoredOn: 'daily', scoredDay: '2026-12-23', priceFinal: true, volumeRatio: 1, distanceFromLow: 40, priceVsSma50: 4 };
  got.history.mockResolvedValue({ strong_setup: { state: 'counted', measured: 119, rose: 61, median: 0, mean: 0, newest: null } });
  got.risk.mockResolvedValue(RISK);
});

describe('the evidence above a practice trade', () => {
  it('gives each line its source and day, and names no results date', async () => {
    expect(await readPracticeEvidence('nvda', NOW)).toEqual({
      reasons: [{ fact: '4% above its 50-day average', from: "Lyra's scan, Wed 23 Dec" }],
      count: { fact: '61 of 119 strong setups rose above costs in 20 trading days', from: 'Track Record, every past strong setup' },
      risk: RISK,
    });
    expect(got.risk).toHaveBeenCalledWith(expect.objectContaining({ symbol: 'NVDA', checkDay: null }));
  });

  it('counts past strong setups only for a name that is one now', async () => {
    got.row.status = 'watch';
    expect((await readPracticeEvidence('NVDA', NOW))?.count).toBeNull();
    expect(got.history).not.toHaveBeenCalled();
  });

  it('keeps the rest when the count could not be read', async () => {
    got.history.mockRejectedValue(new Error('down'));
    expect(await readPracticeEvidence('NVDA', NOW)).toMatchObject({ count: null, risk: RISK });
  });

  it('is nothing for a sample row, an unknown name or a failed read', async () => {
    expect(await readPracticeEvidence('ZZZZ', NOW)).toBeNull();
    got.risk.mockRejectedValue(new Error('down'));
    expect(await readPracticeEvidence('NVDA', NOW)).toBeNull();
    got.row.sample = true;
    expect(await readPracticeEvidence('NVDA', NOW)).toBeNull();
  });
});
