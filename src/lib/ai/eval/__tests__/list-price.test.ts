import { describe, expect, it } from 'vitest';
import MODEL_POOL from '@/lib/ai/model-pool.json';
import { bakeoffListPriceUsd, BAKEOFF_PRICE_AS_OF } from '../list-price';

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
