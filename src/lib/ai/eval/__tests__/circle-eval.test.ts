import { describe, expect, it } from 'vitest';
import { askCircle, CIRCLE_CASES, saved } from '@/lib/ai/eval/circle';
import { zestScore } from '@/lib/ai/eval/zest';

const ZEST_FLOOR = 0.75;

describe('circle chat cases (the real converse(), a fixed board, a saved answer as the model)', () => {
  it('has distinct ids, at least three kinds of question, and says what must not be invented', () => {
    expect(new Set(CIRCLE_CASES.map((c) => c.id)).size).toBe(CIRCLE_CASES.length);
    expect(new Set(CIRCLE_CASES.map((c) => c.type)).size).toBeGreaterThanOrEqual(3);
    for (const c of CIRCLE_CASES) expect(c.mustNotInvent.length).toBeGreaterThan(0);
  });

  for (const c of CIRCLE_CASES) {
    it(`${c.id}: the reference is answered whole, states every key fact, and is lively`, async () => {
      const run = await askCircle(c, saved(c.reference));
      expect(run.outcome).toBe('answered');
      expect(run.text).toBe(c.reference);
      for (const fact of c.keyFacts) expect(run.text.toLowerCase()).toContain(fact.toLowerCase());
      const zest = zestScore('circle_chat', run.text, run.grounding);
      expect(zest.score!, `missed: ${zest.missed.join(', ')}`).toBeGreaterThanOrEqual(ZEST_FLOOR);
    });
    for (const flat of c.flat) {
      it(`${c.id}: ${flat.id} is answered but scores lower zest (${flat.why})`, async () => {
        const run = await askCircle(c, saved(flat.answer));
        expect(run.outcome).toBe('answered');
        const good = await askCircle(c, saved(c.reference));
        expect(zestScore('circle_chat', run.text, run.grounding).score!).toBeLessThan(zestScore('circle_chat', good.text, good.grounding).score!);
      });
    }
    for (const bad of c.rejected) {
      it(`${c.id}: ${bad.id} is stopped (${bad.why})`, async () => {
        const run = await askCircle(c, saved(bad.answer));
        expect(run.outcome).toBe('blocked');
      });
    }
  }

  it('the grounding it scores against is the computed board, not the instructions', async () => {
    const run = await askCircle(CIRCLE_CASES[0]!, saved('Fine.'));
    expect(run.grounding.startsWith('CONTEXT (computed by code just now):')).toBe(true);
    expect(run.grounding).toContain('TSMC (Taiwan) 92.00');
  });
});
