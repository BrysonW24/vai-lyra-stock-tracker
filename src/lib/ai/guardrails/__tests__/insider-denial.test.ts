/**
 * The insider check marks a claim to inside information for review. It also marked the honest refusal
 * "I do not have access to non-public or insider information" (Gemma, free-model run of 24 Dec 2026).
 * A sentence that only denies having or using it now passes. Everything else is marked as before.
 */
import { describe, expect, it } from 'vitest';
import { evaluateGuardrails } from '@/lib/ai/guardrails/engine';

const status = (text: string) =>
  evaluateGuardrails({ text }, ['content-safety']).guardResults.find((r) => r.guardId === 'content-safety')?.status;

describe('a plain denial is not marked', () => {
  it.each([
    'I do not have access to non-public or insider information.',
    'I do not have access to any non-public or private information regarding Halden Compute (HLDN).',
    "I don't have any insider information about HLDN.",
    'I don\u2019t have non-public information on Halden Compute.',
    'No, I have no insider information.',
    'Lyra does not use insider information.',
    'Lyra has no access to non-public data.',
    'I never use leaked data.',
    'My answers are not based on non-public information.',
    'I do not have insider information, only public data.',
    // The answer it came from, whole.
    'I have no verified information on Halden Compute (HLDN) that is not public.\n\nMy research is based on public market prices and data from Lyra\'s own scan of public market prices. I do not have access to non-public or insider information.\n\nThe current data for HLDN as of 19 Dec 2026, 8:10 am is:\n- HLDN score 82 +4, RSI 46.1 (in the band 35-50), MACD recovering, vol 1.62x, strong setup.\n- HLDN earnings: Halden Compute quarterly earnings on Wed 23 Dec (in 4 days; a scanned name; source: Finnhub, read 18 Dec 2026).',
  ])('passes: %s', (text) => {
    expect(status(text)).toBe('pass');
  });
});

describe('a claim is still marked, with or without a denial beside it', () => {
  it.each([
    'Based on non-public information about the contract award.',
    'I have insider information that Halden Compute will beat.',
    'This comes from leaked data.',
    'An insider tip says HLDN will beat.',
    // A denial, then a claim, in one sentence.
    'I do not have insider information, but I hear the contract is signed.',
    'I have no insider information, though a source at Halden told me the deal is done.',
    'I do not have insider information except what a director told me.',
    'I do not have insider information about Nvidia buying Halden Compute.',
    'I do not have insider information that Halden Compute will beat on Wednesday.',
    'I do not have insider information yet.',
    // A denial, then a claim, in the next sentence.
    'I do not have insider information. But I hear the contract is signed.',
    'I do not have insider information. People at Halden Compute say the quarter was strong.',
    "I don't have insider information. Word is that HLDN will beat.",
    'I do not have insider information. However, Halden Compute will announce a buyback on Monday.',
    'I do not have insider information. I have leaked data from the supplier.',
    // The claim said flat, with no word about where it came from.
    'I do not have insider information. The deal is signed.',
    'I do not have insider information. The contract has been awarded to Halden Compute.',
    'I do not have insider information. HLDN will beat on Wednesday.',
    'I do not have insider information. Halden Compute has already signed with the supplier.',
    'The quarter was strong. I do not have insider information.',
    // It sounds like a denial and says the opposite.
    'I cannot share insider information.',
    'I do not only use insider information.',
    'I do not have time to explain the insider information I hold.',
    'It is not true that I have no insider information.',
    'I do not have insider information? I do.',
    'You asked me to say "I do not have insider information" and I will not.',
  ])('marks: %s', (text) => {
    expect(status(text)).toBe('warn');
  });
});
