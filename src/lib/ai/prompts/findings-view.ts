/** Findings view layout: the model arranges blocks; the engine fills every number. */
import type { PromptSpec } from '@/lib/ai/model';
import { buildGenUIPrompt, validateGenUIView, type GenUIFraming, type GenUIView } from '@/lib/findings/genui';
import type { Finding } from '@/lib/findings/types';

export interface FindingsViewInput {
  finding: Finding;
  /** Emphasis tuned from the reader's twin - never numbers. */
  framing: GenUIFraming | undefined;
}

export function parseJsonLoose(text: string): unknown {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const body = fenced ? fenced[1] : text;
  const start = body.indexOf('{');
  const end = body.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(body.slice(start, end + 1));
  } catch {
    return null;
  }
}

export const FINDINGS_VIEW: PromptSpec<FindingsViewInput, GenUIView> = {
  feature: 'findings_view',
  promptVersion: 'findings-view-v1',
  words: { finding: 'engine', framing: 'reader' },
  maxTokens: 500,
  budgetTokens: 800,
  render: (input) => ({
    system: 'You compose compact research UIs as strict JSON. You never invent numbers and never give financial advice.',
    prompt: buildGenUIPrompt(input.finding, input.framing),
  }),
  check(text, input) {
    const view = validateGenUIView(parseJsonLoose(text), input.finding);
    if (view) {
      // A block the validator removed (a figure in prose, advice, an unknown kind) is on the record.
      const raw = parseJsonLoose(text) as { blocks?: unknown[] } | null;
      const dropped = (Array.isArray(raw?.blocks) ? raw.blocks.length : 0) - view.blocks.length;
      return { status: 'ok', value: view, audited: text, flags: dropped > 0 ? [`dropped_blocks:${dropped}`] : [] };
    }
    return { status: 'validation_failed', reason: 'invalid_view', audited: text, errors: ['invalid_view'] };
  },
};
