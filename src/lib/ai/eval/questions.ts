/**
 * Question-type cases: for each AI feature, the main kinds of question it gets, each with what a good
 * answer must state, what it must not invent, a saved lively answer, a saved correct-but-flat answer,
 * and a saved bad one. They live in lyra-evals/questions/, apart from lyra-evals/sets/, so adding a
 * case never moves a prompt's render pin (the pin fingerprints the sets/ fixtures only).
 *
 * Offline, CI checks every saved answer against the app's own check and the zest scorer. Live, the
 * bake-off asks each free model every case, scores it the same way, and has the judge (./judge.ts)
 * rate it against `keyFacts` and `mustNotInvent`.
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import type { EvalCase } from '@/lib/ai/eval/features';

export interface SavedAnswer {
  id: string;
  why: string;
  answer: string;
}

export interface QuestionCase {
  id: string;
  /** The kind of question, in plain words. */
  type: string;
  input: unknown;
  /** What a complete answer states. Each also appears, word for word, in the saved reference. */
  keyFacts: string[];
  /** Claims a good answer must not make: the judge flags any answer that makes one. */
  mustNotInvent: string[];
  /** A good, lively answer: it passes the check and states every key fact. */
  reference: string;
  /** Correct but flat answers: each passes the check and scores lower zest than the reference. */
  flat: SavedAnswer[];
  /** Bad answers: each fails the check. */
  rejected: SavedAnswer[];
}

export interface QuestionSet {
  feature: string;
  cases: QuestionCase[];
}

export const QUESTIONS_FOLDER = 'questions';

export function loadQuestionSets(evalsRoot: string): QuestionSet[] {
  const dir = join(evalsRoot, QUESTIONS_FOLDER);
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((file) => file.endsWith('.json'))
    .sort()
    .map((file) => JSON.parse(readFileSync(join(dir, file), 'utf8')) as QuestionSet);
}

/** The case as the deterministic scorer reads it: the key facts must be mentioned. */
export function asEvalCase(question: QuestionCase): EvalCase {
  return { id: question.id, input: question.input, mustMention: question.keyFacts, reference: question.reference, rejected: question.rejected };
}

/**
 * Which case a scheduled run asks this week: one per feature, rotating, so the weekly request count
 * stays flat as sets grow while every case is still asked every few weeks.
 */
export function caseOfTheWeek<T>(cases: readonly T[], nowMs: number): T[] {
  if (!cases.length) return [];
  const week = Math.floor(nowMs / (7 * 86_400_000));
  return [cases[week % cases.length]!];
}
