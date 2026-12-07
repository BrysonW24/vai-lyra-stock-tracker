/** The plan is worked in the reader's own currency: Australian cash never divides a US dollar price. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readTradePlan } from '../index';
import { getUserConstraints } from '@/lib/ai/user-context';
import { fxRate } from '@/lib/fx';
import type { TradePlan } from '@/lib/edge/trade-plan';

vi.mock('@/lib/ai/user-context', async (original) => ({ ...(await original<object>()), getUserConstraints: vi.fn() }));
vi.mock('@/lib/fx', async (original) => ({ ...(await original<object>()), fxRate: vi.fn() }));

const reader = (baseCurrency: string) =>
  vi.mocked(getUserConstraints).mockResolvedValue({ cashAvailable: 10_000, baseCurrency, maxPositionSizePct: 20 } as never);

const sized = (result: unknown) => result as { plan: TradePlan; text: string };

describe('readTradePlan and currency', () => {
  beforeEach(() => vi.mocked(fxRate).mockReset());

  it('converts a US price before sizing Australian cash', async () => {
    reader('AUD');
    vi.mocked(fxRate).mockResolvedValue({ rate: 1.5, from: 'USD', to: 'AUD', session: '2026-12-04' });
    const result = sized(await readTradePlan({ symbol: 'NVDA', entryPrice: 100, stopPrice: 90 }));
    // 20% of 10,000 AUD is 2,000 AUD, and a share costs 150 AUD: 13 shares, not 20.
    expect(result.plan.entryPrice).toBe(150);
    expect(result.plan.stopPrice).toBe(135);
    expect(result.plan.shares).toBeLessThanOrEqual(13);
    expect(result.text).toContain('1 USD = 1.5 AUD (2026-12-04)');
  });

  it('sizes nothing when there is no rate', async () => {
    reader('AUD');
    vi.mocked(fxRate).mockResolvedValue(null);
    const result = await readTradePlan({ symbol: 'NVDA', entryPrice: 100 });
    expect(result.hasPlan).toBe(false);
  });

  it('asks for no rate when the share and the cash match', async () => {
    reader('AUD');
    const result = sized(await readTradePlan({ symbol: 'CBA.AX', entryPrice: 100 }));
    expect(result.plan.entryPrice).toBe(100);
    expect(fxRate).not.toHaveBeenCalled();
  });
});
