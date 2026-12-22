import { describe, expect, it } from 'vitest';
import { companyHealth, healthWords } from '../health';
import type { AnnualFigures } from '../parse';

const figures = (patch: Partial<AnnualFigures> = {}): AnnualFigures => ({
  periodEnd: '2025-12-31', filed: '2026-02-03', form: '10-K', revenue: 1000, revenueGrowth: 5, grossMargin: 60, operatingMargin: 20,
  netIncome: 100, freeCashFlow: 50, cash: 100, longTermDebt: 300, sharesGrowth: 1, ...patch,
});
const result = (patch: Partial<AnnualFigures>, id: string) => companyHealth(figures(patch)).checks.find((check) => check.id === id)!.result;

describe('company health', () => {
  it('passes a sound company on all five', () => {
    expect(healthWords(companyHealth(figures()))).toBe('Passes 5 of 5 checks');
  });

  it('fails each check on its own figure', () => {
    expect(result({ netIncome: -1 }, 'profit')).toBe('fail');
    expect(result({ freeCashFlow: 0 }, 'cash')).toBe('fail');
    expect(result({ revenueGrowth: -0.1 }, 'sales')).toBe('fail');
    expect(result({ sharesGrowth: 3 }, 'shares')).toBe('pass');
    expect(result({ sharesGrowth: 3.1 }, 'shares')).toBe('fail');
  });

  it('covers debt with cash and four years of spare cash, and never with a cash loss', () => {
    expect(result({ longTermDebt: 300 }, 'debt')).toBe('pass');
    expect(result({ longTermDebt: 301 }, 'debt')).toBe('fail');
    expect(result({ freeCashFlow: -50, longTermDebt: 101 }, 'debt')).toBe('fail');
    expect(result({ freeCashFlow: null, longTermDebt: 90 }, 'debt')).toBe('pass');
    expect(result({ freeCashFlow: null, longTermDebt: 110 }, 'debt')).toBe('unknown');
  });

  it('never counts a missing figure as a pass or a fail', () => {
    const health = companyHealth(figures({ longTermDebt: null, sharesGrowth: undefined, netIncome: -5 }));
    expect(health).toMatchObject({ passed: 2, known: 3 });
    expect(healthWords(health)).toBe('Passes 2 of 3 checks, 2 not in the filing');
    expect(healthWords(companyHealth(figures({ longTermDebt: null, sharesGrowth: undefined, revenueGrowth: null })))).toBe('Too few figures in the filing to check');
  });
});
