/** The check for a call whose answer is a few sentences: guardProse against what the model was given. */
import { guardProse } from '@/lib/ai/guardrails/prose';
import type { Checked } from '@/lib/ai/model';

export function proseCheck(text: string, grounding: string[]): Checked<string> {
  const guarded = guardProse(text, grounding);
  const flags = [
    ...guarded.verdict.warnings,
    ...guarded.strippedFigures.map((figure) => `stripped:${figure}`),
    ...guarded.removedPredictions.map((why) => `prediction:${why}`),
  ];
  if (guarded.ok) return { status: 'ok', value: guarded.text, audited: guarded.text, flags };
  return {
    status: 'refused',
    reason: `guardrail_block: ${guarded.verdict.blockedReasons.join('; ') || 'empty after strip'}`,
    audited: text,
    flags: guarded.verdict.blockedReasons,
  };
}
