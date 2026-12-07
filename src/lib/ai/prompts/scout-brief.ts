/** Scout card read: what several independent headlines about one entity add up to. */
import type { PromptSpec } from '@/lib/ai/model';
import { LYRA_IDENTITY, LYRA_GUARDRAILS, composeSystem } from '@/lib/ai/system-prompt';
import { proseCheck } from './prose-check';

export interface ScoutEvidence {
  title?: string;
  sourceName?: string;
  sourceId?: string;
  publishedAt?: string | null;
}

export interface ScoutBriefInput {
  /** The card's title, built by the scout from the cluster. */
  title: string;
  evidence: ScoutEvidence[];
}

export const SCOUT_BRIEF: PromptSpec<ScoutBriefInput, string> = {
  feature: 'scout_brief',
  promptVersion: 'scout-brief-v1',
  words: { title: 'engine', evidence: 'outlet' },
  maxTokens: 200,
  budgetTokens: 200,
  render(input) {
    const system = composeSystem([
      LYRA_IDENTITY,
      'You will be given the headlines of several independent news items that all mention the same emerging entity or theme. In 2-4 plain sentences, say what these reports collectively suggest is happening. Only use facts present in the headlines - never add numbers, company names, or events they do not contain. This is research context, never investment advice.',
      LYRA_GUARDRAILS,
    ]);
    const lines = input.evidence
      .map((e) => `- ${e.title ?? ''}${e.sourceName ? ` (${e.sourceName}${e.publishedAt ? `, ${String(e.publishedAt).slice(0, 10)}` : ''})` : ''}`)
      .join('\n');
    return { system, prompt: `Card: ${input.title}\nIndependent reports:\n${lines}\n\nWrite the 2-4 sentence read.` };
  },
  // The allow-set is the prompt itself: invented figures or advice lose the sentence or the read.
  check: (text, _input, rendered) => proseCheck(text, [rendered.prompt]),
};
