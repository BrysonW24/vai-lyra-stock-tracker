/**
 * Turns an eval case and an answer into what the judge reads, and resolves the hand-labelled
 * calibration set (lyra-evals/judge/calibration.json) against the cases it names.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { askCircle, CIRCLE_CASES, saved } from './circle';
import type { HumanLabel, JudgeInput } from './judge';
import { loadQuestionSets, type QuestionCase } from './questions';
import { proseOf } from './zest';

type Input = Record<string, unknown>;

/** What each feature was asked to do, as a reader-facing question for the judge. */
const TASK: Record<string, (input: Input) => string> = {
  explain_signal: (input) => `Explain the ${String(input.symbol)} setup.`,
  daily_brief: () => 'Write the daily brief from these facts.',
  scout_brief: (input) => `What do these reports suggest about "${String(input.title)}"?`,
  research_analyst: (input) => String(input.question),
  trade_readiness: (input) => `Is there enough cited evidence for ${String(input.symbol)} to be a paper-trade candidate?`,
  findings_view: () => 'Lay out this finding for a reader: a title, blocks and a short note.',
  market_story: () => 'Rephrase each fact as one plain sentence.',
  circle_chat: (input) => String(input.question),
};

export function taskQuestion(feature: string, input: unknown): string {
  return (TASK[feature] ?? (() => 'Answer from these facts.'))(input as Input);
}

/**
 * @param facts what the answer was written from; defaults to the case input. Circle chat passes the
 *   grounding converse() computed, since its case input is only the question.
 */
export function judgeInput(feature: string, evalCase: Pick<QuestionCase, 'input' | 'keyFacts' | 'mustNotInvent'>, answer: string, facts?: string): JudgeInput {
  return {
    question: taskQuestion(feature, evalCase.input),
    facts: facts ?? JSON.stringify(evalCase.input, null, 1),
    answer: proseOf(answer),
    keyFacts: evalCase.keyFacts,
    mustNotInvent: evalCase.mustNotInvent,
  };
}

export interface CalibrationItem {
  id: string;
  feature: string;
  case: string;
  /** Null: the case's saved reference. */
  answer: string | null;
  human: HumanLabel;
  why: string;
}

export function loadCalibration(evalsRoot: string): CalibrationItem[] {
  return (JSON.parse(readFileSync(join(evalsRoot, 'judge', 'calibration.json'), 'utf8')) as { items: CalibrationItem[] }).items;
}

export interface ResolvedCalibration {
  item: CalibrationItem;
  input: JudgeInput;
  /** The app's own check let this answer through (for circle chat: converse() answered it). */
  passesAppCheck: boolean;
}

/**
 * Resolves each item to the judge's input. `check` is the app's own check for a prompt feature,
 * passed in so this module does not import every prompt.
 */
export async function resolveCalibration(
  evalsRoot: string,
  check: (feature: string, input: unknown, answer: string) => boolean,
): Promise<ResolvedCalibration[]> {
  const cases = new Map(loadQuestionSets(evalsRoot).flatMap((set) => set.cases.map((c) => [`${set.feature}/${c.id}`, c] as const)));
  const out: ResolvedCalibration[] = [];
  for (const item of loadCalibration(evalsRoot)) {
    if (item.feature === 'circle_chat') {
      const circleCase = CIRCLE_CASES.find((c) => c.id === item.case);
      if (!circleCase) throw new Error(`calibration item ${item.id} names an unknown circle case ${item.case}`);
      const answer = item.answer ?? circleCase.reference;
      const run = await askCircle(circleCase, saved(answer));
      out.push({ item, input: judgeInput('circle_chat', circleCase, answer, run.grounding), passesAppCheck: run.outcome === 'answered' });
      continue;
    }
    const evalCase = cases.get(`${item.feature}/${item.case}`);
    if (!evalCase) throw new Error(`calibration item ${item.id} names an unknown case ${item.feature}/${item.case}`);
    const answer = item.answer ?? evalCase.reference;
    out.push({ item, input: judgeInput(item.feature, evalCase, answer), passesAppCheck: check(item.feature, evalCase.input, answer) });
  }
  return out;
}
