/**
 * Every writer sits the same exam (./exam.ts) and is set beside the message code alone writes.
 * A model may be offered for a message type only when it passed every case of that type at least
 * three times over, with no answer missing: the same bar as the app's other AI features.
 */
import { codeMessage, grade, type ExamCase, type Failure } from '@/lib/messaging/exam';
import { MESSAGE_TYPES, type MessageType } from '@/lib/messaging/ledger';

export const REPEATS_FOR_AN_OFFER = 3;

export interface ExamAnswer {
  id: string;
  type: MessageType;
  failures: Array<Failure | 'no_answer'>;
}

export interface TypeVerdict {
  type: MessageType;
  model: { passed: number; asked: number };
  /** Null where no code writes this message yet, so there is nothing to set the model beside. */
  code: { passed: number; cases: number } | null;
  verdict: 'offer' | 'not met' | 'needs 3 repeats';
}

export function markAnswer(testCase: ExamCase, answer: string | null): ExamAnswer {
  return { id: testCase.id, type: testCase.type, failures: answer === null ? ['no_answer'] : grade(testCase, answer) };
}

export function verdicts(cases: ExamCase[], answers: ExamAnswer[], repeats: number): TypeVerdict[] {
  return MESSAGE_TYPES.flatMap((type): TypeVerdict[] => {
    const mine = cases.filter((testCase) => testCase.type === type);
    if (mine.length === 0) return [];
    const asked = answers.filter((answer) => answer.type === type);
    const passed = asked.filter((answer) => answer.failures.length === 0).length;
    // A hand-written reference stands in where no code writes the message: it is not a code result.
    const written = mine.filter((testCase) => !testCase.reference);
    const code = written.length ? { passed: written.filter((testCase) => grade(testCase, codeMessage(testCase)).length === 0).length, cases: written.length } : null;
    const everyCaseAsked = mine.every((testCase) => asked.filter((answer) => answer.id === testCase.id).length >= repeats);
    const verdict = repeats < REPEATS_FOR_AN_OFFER ? 'needs 3 repeats' : everyCaseAsked && passed === asked.length ? 'offer' : 'not met';
    return [{ type, model: { passed, asked: asked.length }, code, verdict }];
  });
}

export function examReport(cases: ExamCase[], answers: ExamAnswer[], repeats: number): string {
  const rows = verdicts(cases, answers, repeats).map(
    (row) => `| ${row.type} | ${row.model.passed}/${row.model.asked} | ${row.code ? `${row.code.passed}/${row.code.cases}` : 'no code writer yet'} | ${row.verdict} |`,
  );
  const misses = answers.filter((answer) => answer.failures.length > 0).map((answer) => `- ${answer.type}/${answer.id}: ${answer.failures.join(', ')}`);
  return [
    '## Messaging exam: this model beside the code-only message',
    '',
    '| Message | Model passed | Code-only passed | Offer the model for it |',
    '| --- | --- | --- | --- |',
    ...rows,
    '',
    ...(misses.length ? ['### Misses', '', ...misses] : ['No misses.']),
    '',
  ].join('\n');
}
