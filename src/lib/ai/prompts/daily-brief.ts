/** Daily brief phrasing: say the facts the app already computed, nothing more. */
import type { PromptSpec } from '@/lib/ai/model';
import { LYRA_IDENTITY, LYRA_GUARDRAILS, LYRA_BRIEF_FORMAT, composeSystem } from '@/lib/ai/system-prompt';
import { proseCheck } from './prose-check';

export interface DailyBriefInput {
  /** The brief as the browser posted it back: screened for injection, still the caller's text. */
  headline: string;
  regimeLabel: string;
  lines: Array<{ label: string; text: string }>;
  /** A sentence about who is reading, or ''. */
  audience: string;
}

export const DAILY_BRIEF: PromptSpec<DailyBriefInput, string> = {
  feature: 'daily_brief',
  promptVersion: 'daily-brief-v1',
  words: { headline: 'reader', regimeLabel: 'reader', lines: 'reader', audience: 'ours' },
  maxTokens: 220,
  budgetTokens: 220,
  render(input) {
    const system = composeSystem([
      LYRA_IDENTITY,
      'You will be given a set of FACTS computed deterministically by the app. Write a brief that conveys those facts naturally.',
      LYRA_GUARDRAILS,
      LYRA_BRIEF_FORMAT,
    ]);
    const lines = input.lines.map((l) => `- ${l.label}: ${l.text}`).join('\n');
    return { system, prompt: `Headline: ${input.headline}\nMarket regime: ${input.regimeLabel}\nFacts:\n${lines}\n\nWrite the brief.${input.audience}` };
  },
  // The allow-set is the facts the model was given.
  check: (text, _input, rendered) => proseCheck(text, [rendered.prompt]),
};
