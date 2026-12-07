/** Which writers have sat the messaging exam, and when. Recorded by lyra-evals/exam-status.mjs. */
import examCases from '../../../lyra-evals/messaging/exam/cases.json';
import recorded from '../../../lyra-evals/messaging/exam/sittings.json';
import { codeMessage, grade, type ExamCase } from '@/lib/messaging/exam';

export interface Sitting {
  writer: string;
  /** YYYY-MM-DD */
  date: string;
  passed: number;
  answers: number;
  cases: number;
  repeats: number;
}

const cases = examCases as unknown as ExamCase[];

/** One line a writer: the code-only message first, then every model that has sat it. */
export function examLines(sittings: Sitting[] = recorded as Sitting[], set: ExamCase[] = cases): string[] {
  const written = set.filter((testCase) => !testCase.reference);
  const passed = written.filter((testCase) => grade(testCase, codeMessage(testCase)).length === 0).length;
  const models = sittings.map((sitting) => {
    const stale = sitting.cases === set.length ? '' : ` - on ${sitting.cases} of today's ${set.length} cases`;
    return `${sitting.writer}: ${sitting.passed} of ${sitting.answers} answers passed on ${sitting.date}${stale}.`;
  });
  return [`Code only: passes ${passed} of the ${written.length} cases code writes.`, ...(models.length ? models : ['No model has sat the exam.'])];
}
