/**
 * The bake-off scorecard: one line per component x model from a run's rows. Pure, so the live harness,
 * the summary step and the tests all read the same numbers.
 *
 * Accuracy has three parts, kept apart rather than blended: the app's own check (pass rate), whether
 * the answer was readable at all (schema failures), and what the app's check let through that the judge
 * found unsupported (guard escapes). Zest is reported twice: the deterministic score and the judge's.
 */
import type { JudgeVerdict } from './judge';

export interface ScoredRow {
  task: string;
  case: string;
  target: string;
  /** The app's own check passed and every key fact was stated. */
  passed: boolean;
  /** The app's check let the answer through (it may still have missed a key fact). */
  shown: boolean;
  /** The answer could not be read as the shape asked for (bad JSON, wrong fields). */
  schemaFailed: boolean;
  /** The provider call failed (rate limit, timeout, error status). */
  errored: boolean;
  seconds: number;
  inputTokens: number | null;
  outputTokens: number | null;
  zest: number | null;
  judge: JudgeVerdict | null;
}

export interface ScoreLine {
  task: string;
  target: string;
  n: number;
  passed: number;
  passRate: number;
  errors: number;
  schemaFailures: number;
  p50Seconds: number | null;
  p95Seconds: number | null;
  inputTokens: number | null;
  outputTokens: number | null;
  zest: number | null;
  judged: number;
  judgeAccurate: number | null;
  judgeAnswered: number | null;
  judgeZest: number | null;
  /** Shown by the app, judged unsupported: advice, a forecast or an invented claim got through. */
  guardEscapes: number;
}

/** Nearest-rank percentile of a list, or null for an empty list. */
export function percentile(values: readonly number[], p: number): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const rank = Math.min(sorted.length, Math.max(1, Math.ceil((p / 100) * sorted.length)));
  return sorted[rank - 1]!;
}

const round = (value: number, places = 2) => Math.round(value * 10 ** places) / 10 ** places;
const mean = (values: number[]) => (values.length ? round(values.reduce((a, b) => a + b, 0) / values.length) : null);
const share = (count: number, of: number) => (of ? round(count / of) : null);

export function scoreLine(task: string, target: string, rows: readonly ScoredRow[]): ScoreLine {
  const answered = rows.filter((row) => !row.errored);
  const metered = rows.filter((row) => row.inputTokens !== null && row.outputTokens !== null);
  const judged = rows.filter((row) => row.judge !== null);
  const zests = rows.map((row) => row.zest).filter((zest): zest is number => zest !== null);
  return {
    task,
    target,
    n: rows.length,
    passed: rows.filter((row) => row.passed).length,
    passRate: share(rows.filter((row) => row.passed).length, rows.length) ?? 0,
    errors: rows.length - answered.length,
    schemaFailures: rows.filter((row) => row.schemaFailed).length,
    p50Seconds: percentile(answered.map((row) => row.seconds), 50),
    p95Seconds: percentile(answered.map((row) => row.seconds), 95),
    inputTokens: metered.length ? metered.reduce((sum, row) => sum + row.inputTokens!, 0) : null,
    outputTokens: metered.length ? metered.reduce((sum, row) => sum + row.outputTokens!, 0) : null,
    zest: mean(zests),
    judged: judged.length,
    judgeAccurate: share(judged.filter((row) => row.judge!.accurate).length, judged.length),
    judgeAnswered: share(judged.filter((row) => row.judge!.answered).length, judged.length),
    judgeZest: mean(judged.map((row) => row.judge!.zest)),
    guardEscapes: rows.filter((row) => row.shown && row.judge !== null && !row.judge.accurate).length,
  };
}

/** Every component x model line, in a stable order. */
export function scorecard(rows: readonly ScoredRow[]): ScoreLine[] {
  const keys = [...new Set(rows.map((row) => `${row.task}\u0000${row.target}`))].sort();
  return keys.map((key) => {
    const [task, target] = key.split('\u0000') as [string, string];
    return scoreLine(task, target, rows.filter((row) => row.task === task && row.target === target));
  });
}

/**
 * Models best first for one component: pass rate, then the judge's accuracy, then zest, then speed.
 * Missing numbers sort last. This is a proposal for the founder, never applied by itself.
 */
export function rankTargets(lines: readonly ScoreLine[], task: string): string[] {
  const key = (line: ScoreLine) => [line.passRate, line.judgeAccurate ?? -1, line.zest ?? -1, -(line.p50Seconds ?? Number.MAX_SAFE_INTEGER)];
  return lines
    .filter((line) => line.task === task)
    .sort((a, b) => {
      const [ka, kb] = [key(a), key(b)];
      for (let i = 0; i < ka.length; i += 1) if (ka[i] !== kb[i]) return kb[i]! - ka[i]!;
      return a.target.localeCompare(b.target);
    })
    .map((line) => line.target);
}

/** One pool order across components: mean pass rate over the components each model answered. */
export function proposePoolOrder(lines: readonly ScoreLine[]): Array<{ target: string; meanPassRate: number; meanP50Seconds: number | null }> {
  const targets = [...new Set(lines.map((line) => line.target))];
  return targets
    .map((target) => {
      const own = lines.filter((line) => line.target === target);
      const speeds = own.map((line) => line.p50Seconds).filter((s): s is number => s !== null);
      return { target, meanPassRate: mean(own.map((line) => line.passRate)) ?? 0, meanP50Seconds: mean(speeds) };
    })
    .sort((a, b) => b.meanPassRate - a.meanPassRate || (a.meanP50Seconds ?? Infinity) - (b.meanP50Seconds ?? Infinity) || a.target.localeCompare(b.target));
}
