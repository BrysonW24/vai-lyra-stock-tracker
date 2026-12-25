// @vitest-environment jsdom
/** A holding nobody can value is left out of "in your account" and counted as left out, never added as worth nothing. */
import { describe, expect, it } from 'vitest';
import { heldIn } from '../TradePlanCard';

const closes = (prices: Record<string, number>) => (symbol: string) => prices[symbol];

describe('what the reader holds, for the plan card', () => {
  it('counts a holding saved with no cost and no close as one that could not be valued, so no total is given', () => {
    // Saved with "I don't know my cost": the price is kept as 0. Lyra has no close for it either.
    const book = [{ symbol: 'NVDA', quantity: 10, averageBuyPrice: 100 }, { symbol: 'KESTR', quantity: 5, averageBuyPrice: 0 }];
    const held = heldIn('USD', book, closes({ NVDA: 120 }), null);
    expect(held.unvalued).toBe(1);
    expect(held.value).toBeUndefined();
    expect(held.byName.has('KESTR')).toBe(false);
    expect(held.byName.get('NVDA')).toBe(1200);
  });

  it('values a holding with no cost by its close when Lyra has one', () => {
    const held = heldIn('USD', [{ symbol: 'KESTR', quantity: 5, averageBuyPrice: 0 }], closes({ KESTR: 40 }), null);
    expect(held).toMatchObject({ value: 200, unvalued: 0 });
  });

  it('still falls back to what was paid when there is no close', () => {
    const held = heldIn('USD', [{ symbol: 'NVDA', quantity: 10, averageBuyPrice: 100 }], closes({}), null);
    expect(held).toMatchObject({ value: 1000, unvalued: 0 });
  });
});
