import { describe, expect, it, vi } from 'vitest';
import { markPrice } from '@/lib/mark-price';

const dashboard = vi.hoisted(() => ({ signals: [{ symbol: 'NVDA', close: 180, sample: true }] as Array<{ symbol: string; close: number; sample?: boolean }> }));
vi.mock('@/lib/data', () => ({ getDashboardData: async () => dashboard }));

import { getPaperAccountSummary, recordPaperFill } from '@/lib/trading/paper-account-store';

describe('markPrice', () => {
  it('is not a sample close, or a missing or bad one', () => {
    expect(markPrice({ close: 180, sample: true })).toBe(0);
    expect(markPrice(undefined)).toBe(0);
    expect(markPrice({ close: Number.NaN })).toBe(0);
    expect(markPrice({ close: 180 })).toBe(180);
  });
});

describe('paper marks', () => {
  it('do not mark an open position to a sample close', async () => {
    recordPaperFill({ symbol: 'NVDA', side: 'buy', quantity: 10, fillPrice: 100, simulatedFee: 0 });
    const [position] = (await getPaperAccountSummary()).positions;
    expect(position.currentPrice).toBe(100);
    expect(position.unrealisedPnl).toBe(0);
  });

  it('mark to a real close', async () => {
    dashboard.signals = [{ symbol: 'NVDA', close: 120 }];
    const [position] = (await getPaperAccountSummary()).positions;
    expect(position.currentPrice).toBe(120);
  });
});
