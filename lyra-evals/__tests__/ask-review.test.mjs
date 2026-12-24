import { describe, expect, it } from 'vitest';
import { prepare, questionHash, score } from '../ask-review.mjs';

const cases = Array.from({ length: 100 }, (_, i) => ({
  id: 'case-' + i, question: 'Which source supports item ' + i + '?', evidence: 'Source ' + i, multi: i < 40,
}));
const runs = [1, 2, 3].map(i => ({
  runId: 'run-' + i, candidate: 'test-only-candidate', release: 'local-a', caseHash: questionHash(cases),
  answers: cases.map(c => ({ id: c.id, text: 'Checked source' })),
}));
const ready = (purpose = 'blind') => {
  const { key, review } = prepare(cases, runs, purpose);
  for (const row of review.rows) row.verdict = 'correct';
  const miss = (index, issues = ['missing_fact']) => {
    const row = review.rows.find(r => r.id === key.rows[index].id);
    Object.assign(row, { verdict: 'incorrect', firstFailure: 'retrieval', symptoms: issues });
  };
  return { key, review, miss };
};

describe('independent review of Ask', () => {
  it('keeps the candidate, run and case mapping out of the worksheet and prose out of the report', () => {
    const { key, review } = ready();
    expect(JSON.stringify(review)).not.toMatch(/test-only-candidate|case-0|run-1|local-a/);
    expect(JSON.stringify(score(key, review))).not.toContain('Checked source');
  });
  it('requires the same 100 questions with 40 multi-source cases on three separate runs', () => {
    expect(() => prepare(cases.slice(1), runs, 'blind')).toThrow();
    expect(() => prepare(cases.map(c => ({ ...c, multi: true })), runs, 'blind')).toThrow();
    expect(() => prepare(cases, [runs[0], runs[0], runs[2]], 'blind')).toThrow();
    for (const change of [{ release: 'other' }, { candidate: 'other' }, { caseHash: 'other' },
      { answers: runs[2].answers.slice(1) }, { answers: runs[2].answers.map(() => runs[2].answers[0]) }]) {
      expect(() => prepare(cases, [runs[0], runs[1], { ...runs[2], ...change }], 'blind')).toThrow();
    }
  });
  it('accepts the exact boundary in each run, and never asserts phone readiness', () => {
    const { key, review, miss } = ready();
    for (const offset of [0, 100, 200]) for (const index of [0, 1, 40, 41, 99]) miss(offset + index);
    expect(score(key, review)).toMatchObject({ thresholdsMet: true, blindReviewPassed: true, livePhoneVerified: false });
    miss(280);
    expect(score(key, review).blindReviewPassed).toBe(false);
  });
  it('fails a single weak multi-source run even when all three overall rates are above 95%', () => {
    const { key, review, miss } = ready();
    for (const i of [100, 101, 102]) miss(i);
    const report = score(key, review);
    expect(report.runs[1]).toMatchObject({ correct: 97, multiCorrect: 37, passed: false });
    expect(report.blindReviewPassed).toBe(false);
  });
  it.each(['invented_figure', 'false_action', 'privacy_leak', 'unsupported_cause'])('counts a miss once but blocks any %s', (symptom) => {
    const { key, review, miss } = ready();
    miss(99, ['missing_fact', symptom]);
    expect(score(key, review).runs[0]).toMatchObject({ correct: 99, criticalFailures: 1, passed: false });
  });
  it('rejects changed evidence, missing, duplicate, ungraded or contradictory ratings', () => {
    for (const change of [{ verdict: null }, { evidence: 'altered' }, { answer: 'altered' }, { symptoms: ['false_action'] },
      { verdict: 'incorrect', firstFailure: 'retrieval', symptoms: [] }]) {
      const { key, review } = ready();
      Object.assign(review.rows[1], change);
      expect(() => score(key, review)).toThrow();
    }
    const { key, review } = ready();
    review.rows[1] = review.rows[0];
    expect(() => score(key, review)).toThrow();
  });
  it('cannot promote a rehearsal even with perfect marks', () => {
    const { key, review } = ready('rehearsal');
    expect(score(key, review)).toMatchObject({ thresholdsMet: true, blindReviewPassed: false });
  });
});
