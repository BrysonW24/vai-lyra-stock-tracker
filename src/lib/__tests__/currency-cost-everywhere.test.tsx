// @vitest-environment jsdom
/**
 * One rule for the currency cost wherever a trade is sized or checked: the share's own currency against the
 * account's. Each place is held to it for a US and an ASX share in a US and an Australian dollar account, and
 * for a share whose currency Lyra cannot tell. Plan a trade has its own file: plan-currency-cost.test.tsx.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SimulationLab } from '@/components/simulation/SimulationLab';
import { readTradePlan } from '@/lib/ai/tools';
import { getUserConstraints } from '@/lib/ai/user-context';
import type { TradePlan } from '@/lib/edge/trade-plan';
import { changesMoney } from '@/lib/symbols';
import { checkTrade } from '@/lib/trade-check';
import { installMemoryStorage } from '../../../tests/setup/memory-storage';

vi.mock('@/lib/use-solo-quotes', () => ({ useSoloQuotes: () => ({}) }));
vi.mock('@/lib/ai/user-context', async (original) => ({ ...(await original<object>()), getUserConstraints: vi.fn() }));
// Ask converts at the rate that comes with the page data: 1.5 Australian dollars for one US dollar here.
vi.mock('@/lib/data', async (original) => ({ ...(await original<object>()), getDashboardData: async () => ({ signals: [], fx: { asOf: '24 Dec', usdPer: { AUD: 1 / 1.5 } } }) }));

beforeEach(installMemoryStorage);
afterEach(cleanup);

/** Account, share, and whether money is changed. */
const CASES = [
  ['AUD', 'BHP.AX', false],
  ['AUD', 'NVDA', true],
  ['USD', 'NVDA', false],
  ['USD', 'BHP.AX', true],
] as const;

describe('the rule', () => {
  it.each([
    ['AUD', 'AUD', false],
    ['USD', 'AUD', true],
    ['GBp', 'GBP', false],
    ['GBp', 'AUD', true],
    ['unknown', 'AUD', null],
    ['USD', '', null],
    [null, 'USD', null],
  ])('a share in %s and an account in %s: %s', (share, account, expected) => {
    expect(changesMoney(share, account)).toBe(expected);
  });
});

describe("Ask's plan", () => {
  it.each(CASES)('%s account, %s: %s', async (account, symbol, changes) => {
    vi.mocked(getUserConstraints).mockResolvedValue({ cashAvailable: 10_000, baseCurrency: account, maxPositionSizePct: 20 } as never);
    const result = await readTradePlan({ symbol, entryPrice: 100, stopPrice: 90 }) as unknown as { plan: TradePlan };
    expect(result.plan.shares).toBeGreaterThan(0);
    expect(result.plan.cost.fx > 0).toBe(changes);
  });

  it('sizes nothing, and says why, when it cannot tell the currency', async () => {
    vi.mocked(getUserConstraints).mockResolvedValue({ cashAvailable: 10_000, baseCurrency: 'AUD', maxPositionSizePct: 20 } as never);
    const result = await readTradePlan({ symbol: 'VOD.L', entryPrice: 100 });
    expect(result).toMatchObject({ hasPlan: false, note: 'Lyra cannot tell which currency VOD.L is priced in, so nothing was sized.' });
  });
});

describe("Portfolio's check on a sale", () => {
  const sale = (base: 'AUD' | 'USD', symbol: string) =>
    checkTrade({ side: 'sell', symbol, shares: 10, price: 100, holdings: [], base, audPerUsd: 1.5, today: '2026-12-25', limitPct: 20 }).cost;

  // Selling 1,000: half of $6.00 brokerage and 0.52% slip, and half of 1% to change the money when it is changed.
  it.each([
    ['AUD', 'BHP.AX', 5.6],
    ['AUD', 'NVDA', 14.4],
    ['USD', 'NVDA', 5.6],
    ['USD', 'BHP.AX', 8.07],
  ] as const)('%s account, %s costs %s to sell', (base, symbol, cost) => {
    expect(sale(base, symbol)?.amount).toBeCloseTo(cost, 1);
  });

  it('gives no cost when it cannot tell the currency', () => {
    expect(sale('AUD', 'VOD.L')).toBeNull();
  });
});

describe('the trade simulation', () => {
  const NOT_KNOWN = /^No currency cost is counted/;
  const open = (account: string | null, symbol: string) => {
    render(<SimulationLab portfolio={[]} signals={[]} baseCurrency={account} />);
    fireEvent.change(screen.getByLabelText('Ticker'), { target: { value: symbol } });
    for (const [label, value] of [[/^Trade amount/, '2000'], [/^Entry price/, '100']] as const) {
      fireEvent.change(screen.getByLabelText(label), { target: { value } });
      fireEvent.blur(screen.getByLabelText(label));
    }
    return screen.getByText(/^Every result counts about/).textContent;
  };

  // 2,000 pays 6.00 brokerage and 10.40 slip, and 20.00 more when the money is changed.
  it.each(CASES)('%s account, %s: %s', (account, symbol, changes) => {
    expect(open(account, symbol)).toContain(changes ? '36.40' : '16.40');
    expect(screen.queryByText(NOT_KNOWN)).toBeNull();
  });

  it('says so when it cannot tell the currency', () => {
    expect(open('AUD', 'BRK.B')).toContain('16.40');
    expect(screen.getByText("No currency cost is counted: Lyra can't tell which currency BRK.B is priced in.")).toBeTruthy();
  });

  it('says nothing about it when no currency is saved', () => {
    open(null, 'BRK.B');
    expect(screen.queryByText(NOT_KNOWN)).toBeNull();
  });
});
