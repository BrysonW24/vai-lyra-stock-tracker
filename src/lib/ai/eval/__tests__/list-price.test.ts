import { describe, expect, it } from 'vitest';
import MODEL_POOL from '@/lib/ai/model-pool.json';
import { bakeoffListPriceUsd, BAKEOFF_PRICE_AS_OF, neuronBudget, neuronsFor } from '../list-price';

describe('dated comparison price, separate from free-tier billing', () => {
  it('has a reviewed list-price rule for every current hosted bake-off candidate', () => {
    expect(BAKEOFF_PRICE_AS_OF).toBe('2026-12-13');
    for (const target of MODEL_POOL.candidates) expect(bakeoffListPriceUsd(target, { inputTokens: 1_000_000, outputTokens: 0 })).not.toBeNull();
  });

  it('uses provider-reported tokens and never treats an unknown model or usage as zero-cost', () => {
    expect(bakeoffListPriceUsd('groq:openai/gpt-oss-120b', { inputTokens: 1000, outputTokens: 500 })).toBeCloseTo(0.000685);
    expect(bakeoffListPriceUsd('cloudflare:@cf/google/gemma-4-26b-a4b-it', { inputTokens: 1000, outputTokens: 500 })).toBeCloseTo(0.00025);
    expect(bakeoffListPriceUsd('groq:unreviewed', { inputTokens: 1000, outputTokens: 500 })).toBeNull();
    expect(bakeoffListPriceUsd('groq:openai/gpt-oss-120b', null)).toBeNull();
    expect(bakeoffListPriceUsd('groq:openai/gpt-oss-120b', { inputTokens: -1, outputTokens: 500 })).toBeNull();
  });
});

describe('Cloudflare neurons', () => {
  const GEMMA = 'cloudflare:@cf/google/gemma-4-26b-a4b-it';
  it('are the published rate for a Cloudflare model, and nothing for Groq', () => {
    expect(neuronsFor(GEMMA, { inputTokens: 1_000_000, outputTokens: 0 })).toBeCloseTo(9_091, 0);
    expect(neuronsFor(GEMMA, { inputTokens: 0, outputTokens: 1_000_000 })).toBeCloseTo(27_273, 0);
    expect(neuronsFor('groq:openai/gpt-oss-120b', { inputTokens: 1_000_000, outputTokens: 0 })).toBe(0);
  });

  it('a run stops before a call that could pass its limit, and counts a call with no usage at its dearest', () => {
    const budget = neuronBudget(60);
    const call = [GEMMA, 7_000, 600] as const; // 2,000 tokens in and at most 600 out: 34.5
    expect(budget.fits(...call)).toBe(true);
    budget.spend(...call, { inputTokens: 2_000, outputTokens: 100 });
    expect(budget.spent()).toBe(21);
    expect(budget.fits(...call)).toBe(true);
    budget.spend(...call, null);
    expect(budget.spent()).toBe(55);
    expect(budget.fits(...call)).toBe(false);
    expect(budget.fits('groq:openai/gpt-oss-120b', 7_000, 1_300)).toBe(true);
  });
});
