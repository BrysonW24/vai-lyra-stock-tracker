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

  it('says the currency is not set, never US dollars, when none is saved or it is not a code', () => {
    for (const baseCurrency of [null, 'dollars']) {
      const block = buildConstraintsBlock({ ...money, baseCurrency });
      expect(block).toContain('12,000 (currency not set)');
      expect(block).not.toContain('$12,000');
    }
  });
});
