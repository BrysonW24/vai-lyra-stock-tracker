#!/usr/bin/env node
/**
 * Fails when any tracked text file has a merge-conflict marker committed (row 611). Runs in the CI frontend job.
 *   node scripts/check-conflict-markers.mjs
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { findConflictMarkers, isCheckedPath } from './lib/conflict-markers.mjs';

const files = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).split('\0').filter(Boolean);
const problems = [];
for (const file of files) {
  if (!isCheckedPath(file)) continue;
  let text;
  try {
    text = readFileSync(file, 'utf8');
  } catch {
    continue; // deleted in the working tree, or a submodule
  }
  if (text.includes('\0')) continue; // binary
  for (const marker of findConflictMarkers(text)) problems.push(`${file}:${marker.line} ${marker.kind} conflict marker`);
}
if (problems.length) {
  console.error(`check:conflicts FAIL - ${problems.length} merge-conflict marker(s) committed:\n`);
  for (const p of problems) console.error(`  - ${p}`);
  console.error('\nResolve the conflict (keep the right side, delete the marker lines) and commit again.');
  process.exit(1);
}
console.log(`check:conflicts OK - no merge-conflict markers in ${files.length} tracked files`);
