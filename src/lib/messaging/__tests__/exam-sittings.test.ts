import { describe, expect, it } from 'vitest';
import examCases from '../../../../lyra-evals/messaging/exam/cases.json';
import type { ExamCase } from '../exam';
import { examLines } from '../exam-sittings';

const cases = examCases as unknown as ExamCase[];
const written = cases.filter((testCase) => !testCase.reference).length;

describe('the exam line on the AI page', () => {
  it('says when no model has sat it', () => {
    expect(examLines([])).toEqual([`Code only: passes ${written} of the ${written} cases code writes.`, 'No model has sat the exam.']);
  });

  it('names who sat it and when, and says when the exam has grown since', () => {
    const [, line] = examLines([{ writer: 'groq:a', date: '2026-12-09', passed: 50, answers: 60, cases: cases.length - 1, repeats: 3 }]);
    expect(line).toBe(`groq:a: 50 of 60 answers passed on 2026-12-09 - on ${cases.length - 1} of today's ${cases.length} cases.`);
  });
});
