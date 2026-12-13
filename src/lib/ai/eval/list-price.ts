import type { TokenUsage } from '@/lib/ai/cost';

/** Dated provider list prices in USD per million tokens; for comparison, never for billing. */
export const BAKEOFF_PRICE_AS_OF = '2026-12-13';
const USD_PER_M: Record<string, { input: number; output: number }> = {
  // https://console.groq.com/docs/model/openai/gpt-oss-120b
  'groq:openai/gpt-oss-120b': { input: 0.33, output: 0.71 },
  // https://console.groq.com/docs/model/qwen/qwen3.8-27b
  'groq:qwen/qwen3.8-27b': { input: 0.80, output: 4.00 },
  // https://console.groq.com/docs/model/openai/gpt-oss-20b
  'groq:openai/gpt-oss-20b': { input: 0.17, output: 0.36 },
  // https://developers.cloudflare.com/workers-ai/models/gemma-4-26b-a4b-it/
  'cloudflare:@cf/google/gemma-4-26b-a4b-it': { input: 0.10, output: 0.30 },
  // https://developers.cloudflare.com/workers-ai/models/gpt-oss-120b/
  'cloudflare:@cf/openai/gpt-oss-120b': { input: 0.35, output: 0.75 },
  // https://developers.cloudflare.com/workers-ai/models/glm-4.7-flash/
  'cloudflare:@cf/zai-org/glm-4.7-flash': { input: 0.0605, output: 0.40 },
  // https://developers.cloudflare.com/workers-ai/models/qwen3.8-27b/
  'cloudflare:@cf/qwen/qwen3.8-27b': { input: 0.45, output: 3.20 },
};

export function bakeoffListPriceUsd(target: string, usage: TokenUsage | null): number | null {
  const price = USD_PER_M[target];
  if (!price || !usage) return null;
  if (![usage.inputTokens, usage.outputTokens].every((value) => Number.isFinite(value) && value >= 0)) return null;
  return (usage.inputTokens * price.input + usage.outputTokens * price.output) / 1_000_000;
}
