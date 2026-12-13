/**
 * The TypeScript half of the trace-shape contract. tests/test_langfuse_contract.py runs the same
 * fixture through the Python workers module; both must produce these attributes, scores, units and
 * failure flags exactly, so a trace from the app and a trace from a nightly job look the same in
 * Langfuse.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { scrubText } from '../scrub';
import {
  GENERATION_UNITS,
  NUMERIC_SCORES,
  SCORE_NAMES,
  isFailure,
  isOutcome,
  normalizeTraceId,
  scoreBodies,
  spanAttributes,
  type GenerationInput,
  type Scores,
} from '../shape';

interface GenerationCase {
  case: string;
  input: Record<string, unknown>;
  context: { environment: string; release: string };
  expected: { attributes: Record<string, unknown>; scores: unknown[]; units: number; failure: boolean };
}
interface Contract {
  generations: GenerationCase[];
  scrub: { in: string; out: string; max?: number }[];
  trace_ids: { in: string; out: string | null }[];
}

const contract = JSON.parse(
  readFileSync(new URL('../../../../../contracts/langfuse/trace-shape.json', import.meta.url), 'utf8'),
) as Contract;

/** The fixture is snake_case (it is shared with Python); the module takes camelCase. */
const toInput = (raw: Record<string, unknown>): GenerationInput => ({
  name: raw.name as string,
  component: raw.component as string,
  provider: raw.provider as string,
  model: raw.model as string,
  latencyMs: raw.latency_ms as number,
  inputTokens: raw.input_tokens as number | null | undefined,
  outputTokens: raw.output_tokens as number | null | undefined,
  outcome: raw.outcome as GenerationInput['outcome'],
  reason: raw.reason as string | undefined,
  sessionId: raw.session_id as string | undefined,
  promptVersion: raw.prompt_version as string | undefined,
  costUsd: raw.cost_usd as number | undefined,
  tags: raw.tags as string[] | undefined,
  metadata: raw.metadata as GenerationInput['metadata'],
  scores: raw.scores as Scores | undefined,
});

const scoreConfigs = JSON.parse(
  readFileSync(new URL('../../../../../contracts/langfuse/score-configs.json', import.meta.url), 'utf8'),
) as { configs: { name: string; dataType: string; minValue?: number; maxValue?: number }[] };

describe('the Langfuse trace shape contract (TypeScript side)', () => {
  it('has cases to check', () => {
    expect(contract.generations.length).toBeGreaterThanOrEqual(4);
    expect(contract.scrub.length).toBeGreaterThanOrEqual(8);
  });

  it('has one Langfuse score config per score the tracer sends, of the right type', () => {
    expect(scoreConfigs.configs.map((c) => c.name)).toEqual([...SCORE_NAMES]);
    for (const c of scoreConfigs.configs) {
      if ((NUMERIC_SCORES as readonly string[]).includes(c.name)) expect([c.dataType, c.minValue, c.maxValue]).toEqual(['NUMERIC', 0, 1]);
      else expect(c.dataType).toBe('BOOLEAN');
    }
  });

  for (const c of contract.generations) {
    it(`builds the agreed span, scores, units and failure flag: ${c.case}`, () => {
      // The raw fixture goes in too, prompt and answer text included: the shape must ignore them.
      const input = { ...c.input, ...toInput(c.input) } as GenerationInput;
      expect(spanAttributes(input, c.context)).toEqual(c.expected.attributes);
      const bodies = scoreBodies(input.scores);
      expect(bodies).toEqual(c.expected.scores);
      expect(GENERATION_UNITS + bodies.length).toBe(c.expected.units);
      const outcome = isOutcome(input.outcome) ? input.outcome : 'error';
      expect(isFailure(outcome, bodies)).toBe(c.expected.failure);
    });
  }

  for (const s of contract.scrub) {
    it(`scrubs ${JSON.stringify(s.in)}`, () => {
      expect(scrubText(s.in, s.max)).toBe(s.out);
    });
  }

  for (const t of contract.trace_ids) {
    it(`turns ${JSON.stringify(t.in)} into an OpenTelemetry trace id`, () => {
      expect(normalizeTraceId(t.in)).toBe(t.out);
    });
  }
});
