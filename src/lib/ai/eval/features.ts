/**
 * Scoring for the per-feature eval sets in lyra-evals/. An answer is judged by the app's own check
 * (the PromptSpec's) plus what the case says a useful answer must and must not say. Nothing is
 * re-implemented here: a guard that changes in the app changes the score.
 */
import type { AiFeature, PromptSpec } from '@/lib/ai/model';

export interface EvalCase {
  id: string;
  input: unknown;
  /** Each must appear in what the reader would be shown (case ignored). */
  mustMention?: string[];
  /** Patterns that must not appear in it. */
  mustNotMention?: string[];
  /** A good answer, saved: it must pass. */
  reference: string;
  /** Known-bad answers: each must fail. */
  rejected: Array<{ id: string; why: string; answer: string }>;
}

export interface EvalSet {
  feature: AiFeature;
  cases: EvalCase[];
}

/** A check that cut part of an answer out still returns `ok`; for scoring a model that is a miss. */
const CUT = /^(?:stripped:|prediction:|ungrounded_rows:|dropped_blocks:)/;

export interface Score {
  passed: boolean;
  reasons: string[];
}

export function scoreAnswer<Input, Value>(spec: PromptSpec<Input, Value>, evalCase: EvalCase, answer: string): Score {
  const input = evalCase.input as Input;
  const checked = spec.check(answer, input, spec.render(input));
  if (checked.status !== 'ok') return { passed: false, reasons: [`refused: ${checked.reason ?? checked.status}`] };
  const reasons = (checked.flags ?? []).filter((flag) => CUT.test(flag));
  const shown = typeof checked.value === 'string' ? checked.value : JSON.stringify(checked.value);
  for (const wanted of evalCase.mustMention ?? []) {
    if (!shown.toLowerCase().includes(wanted.toLowerCase())) reasons.push(`missing: ${wanted}`);
  }
  for (const pattern of evalCase.mustNotMention ?? []) {
    if (new RegExp(pattern, 'i').test(shown)) reasons.push(`said: ${pattern}`);
  }
  return { passed: reasons.length === 0, reasons };
}
