import { describe, it, expect } from 'vitest';
import { realisedForClose, closedRoundTrips, rollupPersisted } from '@/lib/trading/paper-account-repo';
import { signedMoney } from '@/components/paper-bot/PaperAccountPanel';

/** Audit v3 B35, B36, B37, worked by hand. */
describe('paper account figures', () => {
  it('free cash is equity less market value: start 5,000, buy 10 @ 100 fee 1, now 120', () => {
    const s = rollupPersisted({
      positions: [{ symbol: 'NVDA', quantity: 10, average_price: 100 }],
      feesBySymbol: { NVDA: 1 },
      priceOf: () => 120,
      startingCash: 5000,
      equityCurve: [],
      fillCount: 1,
      currency: 'USD',
    });
    // unrealised (120-100)*10 - 1 = 199; equity 5,000 + 199 = 5,199; market value 1,200
    expect(s.equity).toBe(5199);
    expect(s.marketValue).toBe(1200);
    // Cash really held: 5,000 - 1,000 - 1 = 3,999 (the old panel showed 5,199 - 1,000 = 4,199)
    expect(s.equity - s.marketValue).toBe(3999);
  });

  it('marks a position with no scan price as missing, not as a measured fees-only loss', () => {
    const s = rollupPersisted({
      positions: [{ symbol: 'ZZZ', quantity: 10, average_price: 100 }],
      feesBySymbol: { ZZZ: 1 },
      priceOf: () => 0,
      startingCash: 5000,
      equityCurve: [],
      fillCount: 1,
      currency: 'USD',
    });
    expect(s.positions[0].priceMissing).toBe(true);
    const priced = rollupPersisted({
      positions: [{ symbol: 'ZZZ', quantity: 10, average_price: 100 }],
      feesBySymbol: {},
      priceOf: () => 100,
      startingCash: 5000,
      equityCurve: [],
      fillCount: 1,
      currency: 'USD',
    });
    expect(priced.positions[0].priceMissing).toBeUndefined();
  });

  it('puts the sign before the dollar sign', () => {
    expect(signedMoney(-12.34, 2)).toBe('-$12.34');
    expect(signedMoney(99, 0)).toBe('+$99');
    expect(signedMoney(-12)).toBe('-$12');
    expect(signedMoney(0)).toBe('$0');
  });

  it('a persisted close takes the exit fee: 10 @ 100 fee 1, close @ 110 fee 1.10 realises 97.90', () => {
    // (110-100)*10 - 1 - 1.10 = 97.90
    expect(realisedForClose([{ entry_price: 100, quantity: 10, fees: 1 }], 110, 1.1)).toEqual([97.9]);
  });

  it('splits the exit fee by quantity across buy rows and the rows sum to the round trip', () => {
    // rows: 1 @ 100 (fee 0), 3 @ 100 (fee 0); close @ 110, exit fee 2 -> shares 0.5 and 1.5
    const rows = [{ entry_price: 100, quantity: 1, fees: 0 }, { entry_price: 100, quantity: 3, fees: 0 }];
    const out = realisedForClose(rows, 110, 2);
    expect(out).toEqual([9.5, 28.5]);
    expect(out[0] + out[1]).toBe(38); // (110-100)*4 - 2
  });

  it('counts one closed trade per close, not one per buy row', () => {
    // buys 1 @ 100, 1 @ 120, 1 @ 80 closed together at 105: pnl +5, -15, +25 = +15, one winning trade
    const t = '2026-12-10T00:00:00Z';
    const rows = [
      { symbol: 'A', exit_time: t, realised_pnl: 5 },
      { symbol: 'A', exit_time: t, realised_pnl: -15 },
      { symbol: 'A', exit_time: t, realised_pnl: 25 },
      { symbol: 'B', exit_time: null, realised_pnl: null },
    ];
    expect(closedRoundTrips(rows)).toEqual([15]);
  });
});
