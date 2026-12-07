import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import MODEL_POOL from '@/lib/ai/model-pool.json';
import { scoreAnswer, type EvalSet } from '@/lib/ai/eval/features';
import type { PromptSpec } from '@/lib/ai/model';
import { PROMPTS } from '@/lib/ai/prompts';
import { parsePool } from '@/lib/ai/free-pool';

const root = join(process.cwd(), 'lyra-evals');
const sets = readdirSync(join(root, 'sets')).map((file) => JSON.parse(readFileSync(join(root, 'sets', file), 'utf8')) as EvalSet);
const pins = JSON.parse(readFileSync(join(root, 'prompt-pins.json'), 'utf8')) as Record<string, { version: string; sha: string }>;
const specFor = (feature: string) => PROMPTS[feature as keyof typeof PROMPTS] as unknown as PromptSpec<unknown, unknown>;

describe('every AI feature has an eval set that can tell good from bad', () => {
  it('covers every prompt the app can send', () => {
    expect(sets.map((set) => set.feature).sort()).toEqual(Object.keys(PROMPTS).sort());
  });

  for (const set of sets) {
    describe(set.feature, () => {
      for (const evalCase of set.cases) {
        it(`${evalCase.id}: the saved good answer passes`, () => {
          expect(scoreAnswer(specFor(set.feature), evalCase, evalCase.reference)).toEqual({ passed: true, reasons: [] });
        });
        for (const bad of evalCase.rejected) {
          it(`${evalCase.id}: ${bad.id} fails (${bad.why})`, () => {
            expect(scoreAnswer(specFor(set.feature), evalCase, bad.answer).passed).toBe(false);
          });
        }
        it(`${evalCase.id}: the case gives every input the prompt labels, and only inputs it labels`, () => {
          const labelled = Object.keys(specFor(set.feature).words);
          expect(Object.keys(evalCase.input as object).filter((key) => !labelled.includes(key))).toEqual([]);
        });
      }
    });
  }
});

/**
 * A prompt cannot change without its version changing. If this fails, bump `promptVersion` and put
 * the new version and fingerprint in lyra-evals/prompt-pins.json (the failure prints both).
 */
describe('prompt versions', () => {
  for (const set of sets) {
    it(`${set.feature} renders what its version says it renders`, () => {
      const spec = specFor(set.feature);
      const rendered = set.cases.map((evalCase) => spec.render(evalCase.input));
      const sha = createHash('sha256').update(JSON.stringify(rendered)).digest('hex').slice(0, 16);
      expect({ version: spec.promptVersion, sha }).toEqual(pins[set.feature]);
    });
  }
});

describe('one model config', () => {
  it('names only models the gateway can reach, and every pool model is a scored candidate', () => {
    expect(parsePool(MODEL_POOL.freePool.join(','))).toHaveLength(MODEL_POOL.freePool.length);
    expect(parsePool(MODEL_POOL.candidates.join(','))).toHaveLength(MODEL_POOL.candidates.length);
    expect(MODEL_POOL.freePool.filter((model) => !MODEL_POOL.candidates.includes(model))).toEqual([]);
  });

  it('matches the hosted targets the bake-off workflow runs', () => {
    const workflow = readFileSync(join(process.cwd(), '.github/workflows/model-bakeoff.yml'), 'utf8');
    for (const model of MODEL_POOL.candidates) expect(workflow).toContain(model);
  });
});
