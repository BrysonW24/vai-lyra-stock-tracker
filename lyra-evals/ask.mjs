#!/usr/bin/env node
// Ask Lyra's scorecard, from the results of one or more "Model bake-off (app AI prompts)" runs with
// scope: ask. It calls no model.
//
//   node lyra-evals/ask.mjs run1/bakeoff-ts-results.json run2/bakeoff-ts-results.json [--out DIR]
//
// Writes scorecard.md and scorecard.json to DIR (default lyra-evals/results/ask, which is not committed).
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const files = process.argv.slice(2);
const at = files.indexOf('--out');
const [, out] = at < 0 ? [] : files.splice(at, 2);
if (!files.length || files.some((file) => file.startsWith('--')) || (at >= 0 && !out)) {
  console.error('Give one or more results files, and --out DIR if you want one. Nothing was written.');
  process.exit(1);
}
const run = spawnSync(path.join(root, 'node_modules/.bin/vitest'), ['run', '--config', 'lyra-evals/vitest.config.mjs', 'lyra-evals/ask.eval.ts', '--silent=false', '--reporter=dot'], {
  cwd: root,
  stdio: 'inherit',
  env: {
    ...process.env,
    TZ: 'UTC',
    LYRA_ASK_COMMIT: spawnSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).stdout.trim(),
    LYRA_ASK_OUT: path.resolve(process.cwd(), out ?? path.join(here, 'results', 'ask')),
    LYRA_ASK_RESULTS: files.map((file) => path.resolve(process.cwd(), file)).join(','),
  },
});
process.exit(run.status ?? 1);
