/**
 * Asks one model every case in the eval sets and writes a scorecard. Started by run.mjs, never by
 * the normal test run. The prompts, checks and scoring are the app's own.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { scoreAnswer } from '@/lib/ai/eval/features';
import { loadEvalSets } from '@/lib/ai/eval/load-sets';
import { isReasoningModel, REASONING_HEADROOM_TOKENS, type PoolTarget } from '@/lib/ai/free-pool';
import { complete, stripThinking, type AiProvider } from '@/lib/ai/gateway';
import type { PromptSpec } from '@/lib/ai/model';
import { PROMPTS } from '@/lib/ai/prompts';
import { modelPrompt, type ExamCase } from '@/lib/messaging/exam';
import { examReport, markAnswer, type ExamAnswer } from '@/lib/messaging/exam-score';
import examCases from './messaging/exam/cases.json';

const env = process.env;
const target = env.LYRA_EVAL_TARGET ?? '';
const endpoint = env.LYRA_EVAL_ENDPOINT ?? '';
const model = env.LYRA_EVAL_MODEL ?? '';
const out = env.LYRA_EVAL_OUT ?? '';
const wanted = (env.LYRA_EVAL_SETS ?? '').split(',').filter(Boolean);
const repeats = Math.max(1, Number(env.LYRA_EVAL_REPEATS ?? 1));
const pauseMs = Number(env.LYRA_EVAL_PAUSE_MS ?? 0);

const sets = loadEvalSets(__dirname).filter((set) => wanted.length === 0 || wanted.includes(set.feature));

/** The messaging exam runs with every full run, or on its own with --sets messaging_exam. */
const exam = wanted.length === 0 || wanted.includes('messaging_exam') ? (examCases as unknown as ExamCase[]) : [];

async function ask(system: string, prompt: string, maxTokens: number, temperature: number | undefined): Promise<string> {
  if (endpoint) {
    const key = env[env.LYRA_EVAL_KEY_ENV ?? ''] ?? 'local';
    const response = await fetch(`${endpoint.replace(/\/$/, '')}/chat/completions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
      body: JSON.stringify({
        model,
        messages: [{ role: 'system', content: system }, { role: 'user', content: prompt }],
        max_tokens: maxTokens + REASONING_HEADROOM_TOKENS,
        temperature: temperature ?? 0.3,
      }),
    });
    if (!response.ok) throw new Error(`endpoint ${response.status}`);
    const body = (await response.json()) as { choices?: Array<{ message?: { content?: string } }> };
    return stripThinking(body.choices?.[0]?.message?.content ?? '');
  }
  // A hosted target goes through the gateway, so the request is the one production sends.
  const cut = target.indexOf(':');
  const provider = target.slice(0, cut) as AiProvider;
  const targetModel = target.slice(cut + 1);
  const keyEnv: Partial<Record<AiProvider, string>> = {
    cloudflare: 'CLOUDFLARE_AI_TOKEN',
    groq: 'GROQ_API_KEY',
    openrouter: 'OPENROUTER_API_KEY',
    anthropic: 'ANTHROPIC_API_KEY',
    openai: 'OPENAI_API_KEY',
    google: 'GOOGLE_API_KEY',
  };
  const apiKey = env[keyEnv[provider] ?? ''] ?? '';
  if (!apiKey) throw new Error('no_key');
  const headroom = isReasoningModel({ provider, model: targetModel } as PoolTarget) ? REASONING_HEADROOM_TOKENS : 0;
  const result = await complete({ provider, apiKey, model: targetModel, system, prompt, maxTokens: maxTokens + headroom, temperature, timeoutMs: 60_000 });
  return result.text;
}

describe.skipIf(!out)('open model scorecard', () => {
  it(
    'scores every case',
    async () => {
      const rows: Array<{ feature: string; id: string; passed: boolean; reasons: string[]; ms: number; answer: string }> = [];
      for (const set of sets) {
        const spec = PROMPTS[set.feature as keyof typeof PROMPTS] as unknown as PromptSpec<unknown, unknown>;
        for (const evalCase of set.cases) {
          for (let attempt = 0; attempt < repeats; attempt += 1) {
            const { system, prompt } = spec.render(evalCase.input);
            const started = Date.now();
            let answer = '';
            let score: { passed: boolean; reasons: string[] };
            try {
              answer = await ask(system, prompt, spec.maxTokens, spec.temperature);
              score = scoreAnswer(spec, evalCase, answer);
            } catch (error) {
              score = { passed: false, reasons: [`no answer: ${error instanceof Error ? error.message.slice(0, 120) : 'error'}`] };
            }
            rows.push({ feature: set.feature, id: evalCase.id, ...score, ms: Date.now() - started, answer });
            if (pauseMs) await new Promise((resolve) => setTimeout(resolve, pauseMs));
          }
        }
      }
      const marks: Array<ExamAnswer & { answer: string }> = [];
      for (const testCase of exam) {
        for (let attempt = 0; attempt < repeats; attempt += 1) {
          const { system, prompt } = modelPrompt(testCase);
          const answer = await ask(system, prompt, 600, undefined).catch(() => null);
          marks.push({ ...markAnswer(testCase, answer), answer: answer ?? '' });
          if (pauseMs) await new Promise((resolve) => setTimeout(resolve, pauseMs));
        }
      }
      const name = target || `${model} at ${endpoint}`;
      const table = sets.map((set) => {
        const mine = rows.filter((row) => row.feature === set.feature);
        const median = [...mine].map((row) => row.ms).sort((a, b) => a - b)[Math.floor(mine.length / 2)] ?? 0;
        const passed = mine.filter((row) => row.passed).length;
        // The bar for offering a model for a job: every case, three times over.
        const bar = repeats < 3 ? 'needs 3 repeats' : passed === mine.length ? 'met' : 'not met';
        return `| ${set.feature} | ${passed}/${mine.length} | ${(median / 1000).toFixed(1)} | ${bar} |`;
      });
      const misses = rows.filter((row) => !row.passed).map((row) => `- ${row.feature}/${row.id}: ${row.reasons.join('; ')}`);
      mkdirSync(out, { recursive: true });
      writeFileSync(join(out, 'scorecard.json'), `${JSON.stringify({ model: name, rows, messagingExam: marks }, null, 2)}\n`);
      writeFileSync(
        join(out, 'scorecard.md'),
        `# ${name}\n\n| Feature | Passed | Median seconds | Bar |\n| --- | --- | --- | --- |\n${table.join('\n')}\n\n${misses.length ? `## Misses\n\n${misses.join('\n')}\n` : 'No misses.\n'}${marks.length ? `\n${examReport(exam, marks, repeats)}` : ''}`,
      );
      // A scorecard with no answers at all is a broken run, not a model that scored zero.
      expect([...rows, ...marks].some((row) => row.answer !== '')).toBe(true);
    },
    3_600_000,
  );
});
