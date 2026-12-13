import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { scoreAnswer } from '@/lib/ai/eval/features';
import { asEvalCase, caseOfTheWeek, loadQuestionSets } from '@/lib/ai/eval/questions';
import { zestScore } from '@/lib/ai/eval/zest';
import type { PromptSpec } from '@/lib/ai/model';
import { PROMPTS } from '@/lib/ai/prompts';

const sets = loadQuestionSets(join(process.cwd(), 'lyra-evals'));
const specFor = (feature: string) => PROMPTS[feature as keyof typeof PROMPTS] as unknown as PromptSpec<unknown, unknown>;
/** Chat and Smart Money are asked 12 and 8 live cases by the bake-off harness itself. */
const LIVE_HARNESS = ['chat', 'smart_money'];
/** A saved good answer must hit at least this share of its feature's zest parts. */
const ZEST_FLOOR = 0.75;

describe('question-type cases', () => {
  it('cover every app prompt the bake-off harness does not already ask', () => {
    expect(sets.map((set) => set.feature).sort()).toEqual(Object.keys(PROMPTS).filter((feature) => !LIVE_HARNESS.includes(feature)).sort());
  });

  for (const set of sets) {
    describe(set.feature, () => {
      const spec = specFor(set.feature);
      it('has distinct ids and at least two kinds of question', () => {
        expect(new Set(set.cases.map((c) => c.id)).size).toBe(set.cases.length);
        expect(new Set(set.cases.map((c) => c.type)).size).toBeGreaterThanOrEqual(2);
      });
      for (const c of set.cases) {
        it(`${c.id}: the reference passes the app's check and states every key fact`, () => {
          expect(scoreAnswer(spec, asEvalCase(c), c.reference)).toEqual({ passed: true, reasons: [] });
        });
        it(`${c.id}: the reference is lively (zest at or above the floor)`, () => {
          const zest = zestScore(set.feature, c.reference, c.input);
          if (zest.score !== null) expect(zest.score, `missed: ${zest.missed.join(', ')}`).toBeGreaterThanOrEqual(ZEST_FLOOR);
        });
        for (const flat of c.flat) {
          it(`${c.id}: ${flat.id} passes the check but scores lower zest (${flat.why})`, () => {
            const checked = spec.check(flat.answer, c.input, spec.render(c.input));
            expect(checked.status).toBe('ok');
            expect(zestScore(set.feature, flat.answer, c.input).score!).toBeLessThan(zestScore(set.feature, c.reference, c.input).score!);
          });
        }
        for (const bad of c.rejected) {
          it(`${c.id}: ${bad.id} fails (${bad.why})`, () => {
            expect(scoreAnswer(spec, asEvalCase(c), bad.answer).passed).toBe(false);
          });
        }
        it(`${c.id}: gives only inputs the prompt labels, and says what must not be invented`, () => {
          const labelled = Object.keys(spec.words);
          expect(Object.keys(c.input as object).filter((key) => !labelled.includes(key))).toEqual([]);
          expect(c.keyFacts.length).toBeGreaterThan(0);
          expect(c.mustNotInvent.length).toBeGreaterThan(0);
        });
      }
    });
  }

  it('a scheduled run asks one case per feature a week, and every case within a few weeks', () => {
    const week = 7 * 86_400_000;
    const seen = new Set([0, 1, 2].map((n) => caseOfTheWeek(['a', 'b', 'c'], Date.UTC(2026, 11, 14) + n * week)[0]));
    expect(seen).toEqual(new Set(['a', 'b', 'c']));
    expect(caseOfTheWeek([], 0)).toEqual([]);
  });
});
