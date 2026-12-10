#!/usr/bin/env node
/**
 * node scripts/pr-ready.mjs <pr-number> [--sha <full-sha>]
 *
 * Prints one line - merge state, head sha, every CI job's result - and exits 1 if the pull request
 * conflicts, has a job missing, pending or red, is not open, or (with --sha) is not at the head the
 * caller is vouching for. Quote the line in every READY and every verdict. Needs the gh CLI.
 */
import { execFileSync } from 'node:child_process';
import { summarise } from './lib/pr-ready.mjs';

const args = process.argv.slice(2);
const shaAt = args.indexOf('--sha');
const sha = shaAt >= 0 ? args[shaAt + 1] : undefined;
const number = args.find((a, i) => /^\d+$/.test(a) && !(shaAt >= 0 && i === shaAt + 1));
if (!number) {
  console.error('usage: node scripts/pr-ready.mjs <pr-number> [--sha <full-sha>]');
  process.exit(2);
}

let view;
try {
  const out = execFileSync('gh', ['pr', 'view', number, '--json', 'number,state,mergeable,mergeStateStatus,headRefOid,statusCheckRollup'], { encoding: 'utf8' });
  view = JSON.parse(out);
} catch (error) {
  console.log(`PR #${number} => NOT READY (could not read it from gh: ${String(error.message ?? error).split('\n')[0]})`);
  process.exit(1);
}

const { ok, line } = summarise(view, { sha });
console.log(line);
process.exit(ok ? 0 : 1);
