import { describe, expect, it } from 'vitest';
import { percentile, proposePoolOrder, rankTargets, scorecard, type ScoredRow } from '@/lib/ai/eval/scorecard';
import type { JudgeVerdict } from '@/lib/ai/eval/judge';

const judge = (over: Partial<JudgeVerdict> = {}): JudgeVerdict => ({ answered: true, accurate: true, unsupported: [], missing: [], zest: 4, ...over });
const row = (over: Partial<ScoredRow>): ScoredRow => ({
  task: 'explain_signal', case: 'c', target: 'groq:a', passed: true, shown: true, schemaFailed: false, errored: false,
  seconds: 1, inputTokens: 100, outputTokens: 20, zest: 0.8, judge: judge(), ...over,
});

describe('percentile', () => {
  it('is nearest-rank, and null for no values', () => {
    expect(percentile([5, 1, 3, 2, 4], 50)).toBe(3);
    expect(percentile([5, 1, 3, 2, 4], 95)).toBe(5);
    expect(percentile([7], 95)).toBe(7);
    expect(percentile([], 50)).toBeNull();
  });
});

describe('scorecard', () => {
  it('keeps pass rate, schema failures, errors and guard escapes apart', () => {
    const [line] = scorecard([
      row({ seconds: 1 }),
      row({ seconds: 3, passed: false, judge: judge({ accurate: false, unsupported: ['sell now'], zest: 2 }) }),
      row({ seconds: 2, passed: false, shown: false, schemaFailed: true, judge: null, zest: null }),
      row({ errored: true, passed: false, shown: false, seconds: 60, inputTokens: null, outputTokens: null, judge: null, zest: null }),
    ]);
    expect(line).toMatchObject({
      n: 4, passed: 1, passRate: 0.25, errors: 1, schemaFailures: 1,
      p50Seconds: 2, p95Seconds: 3, inputTokens: 300, outputTokens: 60,
      zest: 0.8, judged: 2, judgeAccurate: 0.5, judgeZest: 3, guardEscapes: 1,
    });
  });
  it('an answer the app stopped is never counted as a guard escape', () => {
    const [line] = scorecard([row({ shown: false, passed: false, judge: judge({ accurate: false }) })]);
    expect(line!.guardEscapes).toBe(0);
  });
  it('reports nothing measured as null, never as zero', () => {
    const [line] = scorecard([row({ inputTokens: null, outputTokens: null, zest: null, judge: null })]);
    expect(line).toMatchObject({ inputTokens: null, outputTokens: null, zest: null, judgeAccurate: null, judgeZest: null });
  });
  it('one line per component and model', () => {
    const lines = scorecard([row({}), row({ target: 'groq:b' }), row({ task: 'daily_brief' })]);
    expect(lines.map((l) => `${l.task} ${l.target}`)).toEqual(['daily_brief groq:a', 'explain_signal groq:a', 'explain_signal groq:b']);
  });
});

describe('ranking (a proposal only)', () => {
  const lines = scorecard([
    row({ target: 'groq:slow-good', seconds: 5 }),
    row({ target: 'groq:fast-good', seconds: 1 }),
    row({ target: 'groq:bad', passed: false }),
    row({ target: 'groq:fast-good', task: 'daily_brief', passed: false }),
  ]);
  it('orders one component by pass rate, then judge accuracy, then zest, then speed', () => {
    expect(rankTargets(lines, 'explain_signal')).toEqual(['groq:fast-good', 'groq:slow-good', 'groq:bad']);
  });
  it('orders the pool by mean pass rate across components, then speed', () => {
    expect(proposePoolOrder(lines).map((p) => p.target)).toEqual(['groq:slow-good', 'groq:fast-good', 'groq:bad']);
  });
});
