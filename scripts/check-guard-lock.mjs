#!/usr/bin/env node
// check-guard-lock.mjs - the guardrails are locked: no change to them goes through by accident.
//
// The founder, 13 Dec 2026: "we need a LLM judge as well to see if what the LLM said was accurate
// or not - so we need test cases, expected answers, guardrails that it's not allowed to touch and
// if it fails - we have a continuous loop to optimise on". The loop may tune prompts and pick
// models; it must never loosen the checks that decide whether an answer reaches a reader.
//
// lyra-evals/guard-lock.json holds the sha256 of every guard file: the advice and level
// contracts, the app's guardrails, the worker's read and briefing guards and the app's briefing
// check. This gate fails when a guard file changed, appeared or vanished and the lock does not say
// so - a guard change has to come with its lock change in the same pull request, where a person
// sees both. `node scripts/check-guard-lock.mjs --write` refreshes the lock after a deliberate change.
//
// Exit 0 when the lock matches, 1 when it does not. No network, no judgement calls.

import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const LOCK = 'lyra-evals/guard-lock.json';

// Folders whose every file of these kinds is a guard (tests excluded), and single guard files.
const GUARD_DIRS = [
  { dir: 'contracts/guardrails', ext: '.json' },
  { dir: 'src/lib/ai/guardrails', ext: '.ts' },
];
const GUARD_FILES = [
  'workers/stock_scanner/ai_read_guard.py',
  'workers/stock_scanner/briefing_guard.py',
  'src/lib/updates/briefing-check.ts',
];

function guardFiles(base = root) {
  const found = [];
  for (const { dir, ext } of GUARD_DIRS) {
    const abs = join(base, dir);
    if (!existsSync(abs)) continue;
    for (const entry of readdirSync(abs, { withFileTypes: true })) {
      if (entry.isFile() && entry.name.endsWith(ext)) found.push(relative(base, join(abs, entry.name)));
    }
  }
  for (const file of GUARD_FILES) if (existsSync(join(base, file))) found.push(file);
  return found.map((file) => file.split('\\').join('/')).sort();
}

function hashes(base = root) {
  return Object.fromEntries(guardFiles(base).map((file) => [file, createHash('sha256').update(readFileSync(join(base, file))).digest('hex')]));
}

/** What differs between the lock and the files: changed, new (not in the lock) and gone. */
function compare(locked, actual) {
  const changed = Object.keys(actual).filter((file) => file in locked && locked[file] !== actual[file]);
  const added = Object.keys(actual).filter((file) => !(file in locked));
  const removed = Object.keys(locked).filter((file) => !(file in actual));
  return { changed, added, removed, ok: changed.length + added.length + removed.length === 0 };
}

function main() {
  const actual = hashes();
  if (process.argv.includes('--write')) {
    const lock = {
      $comment: 'sha256 of every guard file. Written by `node scripts/check-guard-lock.mjs --write` after a deliberate guard change; checked in CI by `npm run check:guard-lock`. Never written by an automated tuning loop.',
      files: actual,
    };
    writeFileSync(join(root, LOCK), `${JSON.stringify(lock, null, 2)}\n`);
    console.log(`guard-lock: wrote ${Object.keys(actual).length} guard file(s) to ${LOCK}`);
    return 0;
  }
  if (!existsSync(join(root, LOCK))) {
    console.error(`guard-lock FAIL - ${LOCK} is missing. Run: node scripts/check-guard-lock.mjs --write`);
    return 1;
  }
  const locked = JSON.parse(readFileSync(join(root, LOCK), 'utf8')).files ?? {};
  const { changed, added, removed, ok } = compare(locked, actual);
  if (ok) {
    console.log(`guard-lock: OK - ${Object.keys(actual).length} guard files match the lock`);
    return 0;
  }
  console.error('guard-lock FAIL - a guard changed without its lock:');
  for (const file of changed) console.error(`  - changed: ${file}`);
  for (const file of added) console.error(`  - new guard file, not in the lock: ${file}`);
  for (const file of removed) console.error(`  - in the lock but gone: ${file}`);
  console.error('\nIf the change is deliberate, run `node scripts/check-guard-lock.mjs --write` and commit the lock with it,');
  console.error('and say in the pull request what the guard now lets through or stops.');
  return 1;
}

process.exit(main());
