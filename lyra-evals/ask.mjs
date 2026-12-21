#!/usr/bin/env node
// Ask Lyra's own evals, for a model whose key is not here. Three steps, none of which calls a model.
//
//   node lyra-evals/ask.mjs build                         the requests, exactly as the app would send them
//   node lyra-evals/ask.mjs judge --answers a.json,b.json the judge's requests for those answers
//   node lyra-evals/ask.mjs score --answers a.json,b.json --verdicts c.json      the scorecard
//
// --answers on build  leave out what is already answered, for a script of the rest
// --targets a,b   models to build for (default: every Cloudflare candidate in model-pool.json)
// --groups a,b    theme, source, source-empty, synthesis, action, guard (default: all)
// --batch N       questions per connector script, each asked of every model (default 19)
// --out DIR       where files go (default lyra-evals/results/ask, which is not committed)
//
// `build` and `judge` write requests.json (every full body) and connector/*.js: the same requests as
// short scripts for the Cloudflare connector's execute tool. Save what each script returns as JSON and
// hand the files to `judge` and `score`. The bake-off workflow's results file (scope: ask) can be given
// to --answers and --verdicts too. A paid or over-allowance run is the founder's yes: `build` prints the estimate.
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const [step, ...rest] = process.argv.slice(2);
const args = {};
for (let i = 0; i < rest.length; i += 2) args[rest[i].replace(/^--/, '')] = rest[i + 1];
const KNOWN = ['targets', 'groups', 'batch', 'out', 'answers', 'verdicts'];

const fail = (why) => {
  console.error(`${why} Nothing was written.`);
  process.exit(1);
};
if (!['build', 'judge', 'score'].includes(step)) fail('Say build, judge or score.');
for (const name of Object.keys(args)) if (!KNOWN.includes(name) || args[name] === undefined) fail(`--${name} is not an option, or has no value.`);
if (step !== 'build' && !args.answers) fail('--answers is needed: the files the model run gave back.');

const commit = spawnSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).stdout.trim();
const absolute = (list = '') => list.split(',').filter(Boolean).map((file) => path.resolve(process.cwd(), file)).join(',');
const run = spawnSync(path.join(root, 'node_modules/.bin/vitest'), ['run', '--config', 'lyra-evals/vitest.config.mjs', 'lyra-evals/ask.eval.ts', '--silent=false', '--reporter=dot'], {
  cwd: root,
  stdio: 'inherit',
  env: {
    ...process.env,
    TZ: 'UTC',
    LYRA_ASK_STEP: step,
    LYRA_ASK_COMMIT: commit,
    LYRA_ASK_OUT: path.resolve(process.cwd(), args.out ?? path.join(here, 'results', 'ask')),
    LYRA_ASK_TARGETS: args.targets ?? '',
    LYRA_ASK_GROUPS: args.groups ?? '',
    LYRA_ASK_BATCH: args.batch ?? '19',
    LYRA_ASK_ANSWERS: absolute(args.answers),
    LYRA_ASK_VERDICTS: absolute(args.verdicts),
  },
});
process.exit(run.status ?? 1);
