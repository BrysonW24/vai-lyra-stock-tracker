import { describe, expect, it } from 'vitest';
import { buildConstraintsBlock } from '@/lib/ai/user-context';

const money = { cashAvailable: 12000, maxPositionSizePct: 10, defaultTradeAmount: 500, monthlyContribution: 250, goalTargetAmount: 50000 };

describe('the profile block carries the reader\'s own currency', () => {
  it('prints every amount in their currency', () => {
    const block = buildConstraintsBlock({ ...money, baseCurrency: 'aud' });
    for (const amount of ['A$12,000.00', 'A$1,200.00', 'A$500.00', 'A$250.00', 'A$50,000.00', 'A$38,000.00']) {
      expect(block).toContain(amount);
    }
    // No bare dollar sign is left, which a reader of Australian dollars would take for US ones.
    expect(block).not.toMatch(/(?<!A)\$\d/);
  });

  it('uses US dollars when no currency is saved, and does not fail on a bad one', () => {
    expect(buildConstraintsBlock({ ...money, baseCurrency: null })).toContain('$12,000.00');
    expect(buildConstraintsBlock({ ...money, baseCurrency: 'dollars' })).toContain('$12,000.00');
  });
});
