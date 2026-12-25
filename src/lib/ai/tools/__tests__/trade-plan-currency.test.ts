/** The plan is worked in the reader's own currency, at the rate of the total on their pages: Australian cash never divides a US dollar price. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readTradePlan } from '../index';
import { getUserConstraints } from '@/lib/ai/user-context';
import { fxRate } from '@/lib/fx';
import type { TradePlan } from '@/lib/edge/trade-plan';
import type { FxRates } from '@/lib/portfolio-totals';

vi.mock('@/lib/ai/user-context', async (original) => ({ ...(await original<object>()), getUserConstraints: vi.fn() }));
const page = vi.hoisted(() => ({ fx: null as FxRates | null }));
vi.mock('@/lib/data', async (original) => ({ ...(await original<object>()), getDashboardData: async () => ({ signals: [], fx: page.fx }) }));
vi.mock('@/lib/fx', async (original) => ({ ...(await original<object>()), fxRate: vi.fn() }));

const reader = (baseCurrency: string) =>
  vi.mocked(getUserConstraints).mockResolvedValue({ cashAvailable: 10_000, baseCurrency, maxPositionSizePct: 20 } as never);

const sized = (result: unknown) => result as { plan: TradePlan; text: string };

describe('readTradePlan and currency', () => {
  beforeEach(() => {
    page.fx = { asOf: '24 Dec', usdPer: { AUD: 1 / 1.5 }, source: 'European Central Bank' };
    vi.mocked(fxRate).mockReset();
  });

  it('converts a US price before sizing Australian cash', async () => {
    reader('AUD');
    const result = sized(await readTradePlan({ symbol: 'NVDA', entryPrice: 100, stopPrice: 90 }));
    // 20% of 10,000 AUD is 2,000 AUD, and a share costs 150 AUD: 13 shares, not 20.
    expect(result.plan.entryPrice).toBe(150);
    expect(result.plan.stopPrice).toBe(135);
    expect(result.plan.shares).toBeLessThanOrEqual(13);
    expect(result.text).toContain('1 USD = 1.5 AUD (24 Dec, European Central Bank)');
    expect(fxRate).not.toHaveBeenCalled();
  });

  it('sizes nothing when the total has no rate, and reads no other', async () => {
    reader('AUD');
    page.fx = null;
    const result = await readTradePlan({ symbol: 'NVDA', entryPrice: 100 });
    expect(result.hasPlan).toBe(false);
    expect(fxRate).not.toHaveBeenCalled();
  });

  it('asks for no rate when the share and the cash match', async () => {
    reader('AUD');
    const result = sized(await readTradePlan({ symbol: 'CBA.AX', entryPrice: 100 }));
    expect(result.plan.entryPrice).toBe(100);
    expect(fxRate).not.toHaveBeenCalled();
  });

  it('sizes nothing, and does not ask for the currency, when it could not be read', async () => {
    vi.mocked(getUserConstraints).mockResolvedValue({ unread: true });
    const result = (await readTradePlan({ symbol: 'NVDA', entryPrice: 100 })) as { hasPlan: boolean; note: string };
    expect(result.hasPlan).toBe(false);
    expect(result.note).toContain('could not be loaded');
  });
});
