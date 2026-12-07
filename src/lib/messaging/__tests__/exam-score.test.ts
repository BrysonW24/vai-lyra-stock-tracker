import { describe, expect, it } from 'vitest';
import cases from '../../../../lyra-evals/messaging/exam/cases.json';
import { codeMessage, type ExamCase } from '../exam';
import { examReport, markAnswer, verdicts } from '../exam-score';

const exam = cases as unknown as ExamCase[];
const sit = (answer: (testCase: ExamCase) => string | null, repeats: number) =>
  exam.flatMap((testCase) => Array.from({ length: repeats }, () => markAnswer(testCase, answer(testCase))));

describe('writers beside the code-only message', () => {
  it('offers a writer that passes every case three times, type by type', () => {
    const rows = verdicts(exam, sit(codeMessage, 3), 3);
    expect(rows.map((row) => row.verdict)).toEqual(rows.map(() => 'offer'));
    expect(rows.filter((row) => row.code).every((row) => row.code!.passed === row.code!.cases)).toBe(true);
  });

  it('never offers on fewer than three repeats', () => {
    expect(new Set(verdicts(exam, sit(codeMessage, 1), 1).map((row) => row.verdict))).toEqual(new Set(['needs 3 repeats']));
  });

  it('withholds a type for one bad or missing answer, and only that type', () => {
    const answers = sit(codeMessage, 3);
    const first = answers.findIndex((answer) => answer.type === 'briefing');
    answers[first] = markAnswer(exam.find((testCase) => testCase.id === answers[first]!.id)!, null);
    const rows = verdicts(exam, answers, 3);
    expect(rows.find((row) => row.type === 'briefing')!.verdict).toBe('not met');
    expect(rows.filter((row) => row.type !== 'briefing').every((row) => row.verdict === 'offer')).toBe(true);
    expect(examReport(exam, answers, 3)).toContain('no_answer');
  });

  it('does not offer a type some of whose cases were never asked', () => {
    expect(verdicts(exam, [], 3).every((row) => row.verdict === 'not met')).toBe(true);
  });
});
