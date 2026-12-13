#!/usr/bin/env node
// Scores one model on the app's own AI features and writes a scorecard. Modelled on the Vivacity
// SaaS's scripts/local-evals/run.mjs: the cases, prompts, checks and scorers are the app's.
//
//   node lyra-evals/run.mjs --label gpt-oss-120b --target groq:openai/gpt-oss-120b
//   node lyra-evals/run.mjs --label gemma --model local --endpoint http://127.0.0.1:8080/v1
//   node lyra-evals/run.mjs --label mine --local yes     (see LOCAL-SCORING.md)
//
// --label NAME      the scorecard's folder under lyra-evals/results/
// --target P:MODEL  a hosted model through the app's own gateway (its key comes from the environment)
// --endpoint URL    or any OpenAI-compatible base address ending /v1, with --model ID
// --local yes       the model on this machine named by LYRA_LOCAL_URL and LYRA_LOCAL_MODEL
// --key-env NAME    the environment variable holding that endpoint's key, if it needs one
// --sets a,b        features to run (default: all of lyra-evals/sets/, and the messaging exam: messaging_exam)
// --repeats N       ask each case N times (default 1)
// --pause N         seconds between calls, for a free tier with a per-minute limit
//
// Every case is made up. None holds a real reader's data, and none may be added here.
// Paid models are refused here: use lyra-evals/founder-live-evals.sh.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { localEndpoint } from './local-endpoint.mjs';
import modelPool from '../src/lib/ai/model-pool.json' with { type: 'json' };

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const args = {};
for (let i = 2; i < process.argv.length; i += 2) args[process.argv[i].replace(/^--/, '')] = process.argv[i + 1];

const fail = (why) => {
  console.error(`${why} Nothing was run.`);
  process.exit(1);
};
if (!args.label || !/^[\w.-]+$/.test(args.label)) fail('--label is needed: letters, numbers, dots and dashes.');
if (args.local) {
  if (args.target || args.endpoint || args.model) fail('--local takes its address and model from the environment.');
  const local = localEndpoint(process.env);
  if (local.error) fail(local.error);
  Object.assign(args, local);
}
if (Boolean(args.target) === Boolean(args.endpoint)) fail('Give --target or --endpoint, one of the two.');
if (args.endpoint && !args.model) fail('--model is needed with --endpoint.');
const FREE = ['groq', 'cloudflare', 'openrouter'];
const paid = args.target && !FREE.includes(args.target.split(':')[0]);
if (paid && process.env.LYRA_EVAL_CONFIRM_SPEND !== 'true') fail('That is a paid model.');
if (args.target && !modelPool.candidates.includes(args.target) && process.env.LYRA_EVAL_CONFIRM_SPEND !== 'true') {
  fail('This target is not on the reviewed free-model candidate list.');
}
if (args.target?.startsWith('openrouter:') && !args.target.endsWith(':free') && process.env.LYRA_EVAL_CONFIRM_SPEND !== 'true') {
  fail('An OpenRouter model without ":free" is billed.');
}
if (args.endpoint && process.env.LYRA_EVAL_CONFIRM_SPEND !== 'true') {
  let host = '';
  try { host = new URL(args.endpoint).hostname; } catch { /* fail below */ }
  if (!['127.0.0.1', 'localhost', '[::1]'].includes(host)) fail('A remote endpoint needs explicit spend confirmation.');
}

const out = path.join(here, 'results', args.label);
const run = spawnSync(path.join(root, 'node_modules/.bin/vitest'), ['run', '--config', 'lyra-evals/vitest.config.mjs'], {
  cwd: root,
  stdio: 'inherit',
  env: {
    ...process.env,
    TZ: 'UTC',
    LYRA_EVAL_OUT: out,
    LYRA_EVAL_TARGET: args.target ?? '',
    LYRA_EVAL_ENDPOINT: args.endpoint ?? '',
    LYRA_EVAL_MODEL: args.model ?? '',
    LYRA_EVAL_KEY_ENV: args['key-env'] ?? '',
    LYRA_EVAL_SETS: args.sets ?? '',
    LYRA_EVAL_REPEATS: args.repeats ?? '1',
    LYRA_EVAL_PAUSE_MS: String(Number(args.pause ?? 0) * 1000),
  },
});
const card = path.join(out, 'scorecard.md');
if (existsSync(card)) console.log(readFileSync(card, 'utf8'));
process.exit(run.status ?? 1);
