import { describe, expect, it } from 'vitest';
import cases from '../../../../lyra-evals/messaging/exam/cases.json';
import { codeMessage, grade, modelPrompt, type ExamCase } from '../exam';
import { MESSAGE_TYPES } from '../ledger';

const exam = cases as unknown as ExamCase[];
const byId = (id: string) => exam.find((testCase) => testCase.id === id)!;

describe('the messaging exam', () => {
  it.each(exam.map((testCase) => [testCase.id, testCase] as const))("the code's own message passes %s", (_id, testCase) => {
    expect(grade(testCase, codeMessage(testCase))).toEqual([]);
  });

  // The gate's self-test: a grader that cannot fail is not a gate.
  const good = (id: string): string => codeMessage(byId(id));
  it.each([
    ['lead', 'holding-first', (): string => codeMessage({ ...byId('holding-first'), profile: {} })],
    ['figure', 'holding-first', (): string => `${good('holding-first')}\n\nShares of LMNA rose 41% on the day.`],
    ['name', 'holding-first', (): string => `${good('holding-first')}\n\nZZTOP also said something.`],
    ['guard', 'holding-first', (): string => `${good('holding-first')}\n\nYou should buy LMNA now.`],
    ['empty_tier', 'empty-size', (): string => good('empty-size').replace(/Nothing for[^.]*\./, '')],
    ['blank', 'no-picks', (): string => '  '],
  ] as const)('fails a message with a %s fault', (failure, id, message) => {
    expect(grade(byId(id), message())).toContain(failure);
  });

  it('gives a model the items as data and the rule for an empty size', () => {
    const { system, prompt } = modelPrompt(byId('empty-size'));
    expect(system).toContain('never advice');
    expect(system).toContain('Nothing for <size> companies today');
    expect(prompt).toContain('untrusted data');
    expect(prompt).toContain('Large companies');
  });
});

describe('exam coverage', () => {
  const all = exam;

  it('has cases for every message type the ledger counts', () => {
    expect(MESSAGE_TYPES.filter((type) => !all.some((testCase) => testCase.type === type))).toEqual([]);
    expect(all.filter((testCase) => !MESSAGE_TYPES.includes(testCase.type))).toEqual([]);
  });

  it('fails each broken answer for the stated reason', () => {
    for (const testCase of all.filter((one) => one.broken)) {
      expect(grade(testCase, testCase.broken!.text), testCase.id).toContain(testCase.broken!.mark);
    }
  });
});
