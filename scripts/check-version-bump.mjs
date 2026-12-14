#!/usr/bin/env node
/**
 * Pre-push guard: you cannot ship code without recording a release.
 *
 * If the commits being pushed change shippable code (src / supabase / workers / public), they must
 * either add a release note (release-notes/<name>.json) or move the app version (RELEASES[0].version
 * in src/lib/version.ts) up, as `npm run release:stamp` does. It also fails if package.json and
 * version.ts have drifted apart, if a moved version did not move UP vs origin/main, if a note is
 * invalid, or if a waiting note is removed without being released.
 *
 * NOT shippable, and therefore not gated: test files (`__tests__/`, `tests/`, `*.test.ts`, `*.spec.ts`).
 * They never reach a user, so they cannot justify a user-facing changelog entry.
 *
 * What is compared is what is in the COMMITS BEING PUSHED (git show HEAD:...), not the working
 * tree - otherwise an uncommitted bump satisfies this hook while CI, which only sees the commit,
 * fails. The hook and CI must always agree.
 *
 * Escape hatch (rare - docs-only fixups, emergencies): VD_SKIP_VERSION=1 git push
 */
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import { versionFrom, semverCmp, shippableChanges } from './lib/gate-logic.mjs';
import { isNotePath, parseNote } from './lib/release-notes.mjs';

if (process.env.VD_SKIP_VERSION === '1') {
  console.log('[version-guard] skipped (VD_SKIP_VERSION=1)');
  process.exit(0);
}

const sh = (cmd) => execSync(cmd, { encoding: 'utf8' }).trim();
const trySh = (cmd) => {
  try {
    return sh(cmd);
  } catch {
    return null;
  }
};

const fail = (lines) => {
  console.error('\n\x1b[31m[version-guard] push blocked\x1b[0m');
  for (const l of lines) console.error('  ' + l);
  console.error('');
  process.exit(1);
};

// versionFrom / semverCmp / shippableChanges are the pure detection rules, shared with the gate
// self-tests (scripts/lib/gate-logic.mjs) so a regression that stops detecting is caught in CI.

const localSrc = fs.readFileSync('src/lib/version.ts', 'utf8');
const localVersion = versionFrom(localSrc);
const pkgVersion = JSON.parse(fs.readFileSync('package.json', 'utf8')).version;

if (!localVersion) fail(['Could not read RELEASES[0].version from src/lib/version.ts.']);

// 1. version.ts and package.json must agree.
if (pkgVersion !== localVersion) {
  fail([
    `package.json version (${pkgVersion}) != version.ts (${localVersion}).`,
    'Run: npm run release   (syncs package.json + CHANGELOG to version.ts)',
  ]);
}

// 2. If shippable code changed vs origin/main, the version must have moved.
const remoteSrc = trySh('git show origin/main:src/lib/version.ts');
const changed = trySh('git diff --name-only origin/main...HEAD');
if (remoteSrc && changed !== null) {
  const remoteVersion = versionFrom(remoteSrc);
  // Judge the version in the COMMITS BEING PUSHED, not the working tree. Reading version.ts off disk
  // let an unrelated uncommitted bump (e.g. a concurrent release in progress) satisfy the hook while
  // CI - which only ever sees the commit - correctly failed. A gate that disagrees with CI is a gate
  // that lies, so fall back to the disk copy only when HEAD has no version.ts.
  const headSrc = trySh('git show HEAD:src/lib/version.ts');
  const pushedVersion = (headSrc && versionFrom(headSrc)) || localVersion;

  // Shippable = product code (src/supabase/workers/public/content/sql/contracts + root config),
  // minus test files (they never reach a user). See shippableChanges in scripts/lib/gate-logic.mjs.
  const shippable = shippableChanges(changed.split('\n'));

  // A release is recorded either by a note this change adds (release-notes/<name>.json, numbered
  // later by `npm run release:stamp`) or by moving the version up, as the stamp itself does.
  const statuses = (trySh('git diff --name-status --no-renames origin/main...HEAD') ?? '')
    .split('\n')
    .filter(Boolean)
    .map((line) => line.split('\t'));
  const notes = (...wanted) => statuses.filter(([s, path]) => wanted.includes(s) && isNotePath(path)).map(([, path]) => path);
  const problems = notes('A', 'M').flatMap((path) => parseNote(trySh(`git show "HEAD:${path}"`) ?? '', path).errors);
  if (problems.length > 0) fail(['A release note is not valid:', ...problems, 'Shape: see release-notes/README.md']);
  const added = notes('A');
  const movedUp = Boolean(remoteVersion) && semverCmp(pushedVersion, remoteVersion) > 0;

  // A waiting note leaves only by being stamped (the version moves) or replaced by another.
  const dropped = notes('D');
  if (dropped.length > 0 && !movedUp && added.length === 0) {
    fail([
      `This removes a waiting release note without releasing it: ${dropped.join(', ')}`,
      'Keep it, or add a note of your own that says what changed (a revert needs one too).',
    ]);
  }

  if (shippable.length > 0 && remoteVersion && pushedVersion === remoteVersion && added.length === 0) {
    fail([
      `You are pushing ${shippable.length} shippable change(s) with no release note.`,
      'Add release-notes/<your-branch>.json: {"title": "...", "highlights": ["..."]}',
      'Leave src/lib/version.ts, package.json and CHANGELOG.md alone.',
      'Changed: ' + shippable.slice(0, 6).join(', ') + (shippable.length > 6 ? ', ...' : ''),
      'Emergency bypass: VD_SKIP_VERSION=1 git push',
    ]);
  }

  // 3. A moved version must move UP. Two agent sessions sharing one tree share the version
  // counter with no lock: on 2026-07-17 a session prepended 0.43.1 while origin/main already
  // carried 0.44.0, so APP_VERSION (derived from RELEASES[0]) went BACKWARDS on a green push -
  // the landing badge, /whats-new, and the deploy-smoke floor all regressed. Presence checking
  // cannot see that; only comparing against origin/main's head can. Renumber ABOVE the remote
  // head (fetch first if this fires unexpectedly - the other session may have shipped).
  if (remoteVersion && pushedVersion !== remoteVersion && semverCmp(pushedVersion, remoteVersion) <= 0) {
    fail([
      `Version would move backwards: pushing v${pushedVersion} but origin/main already carries v${remoteVersion}.`,
      'A concurrent session has likely shipped ahead of you. Renumber your RELEASES entry ABOVE',
      `v${remoteVersion} in src/lib/version.ts, then run \`npm run release\` again.`,
      'Deliberate rollback (rare): VD_SKIP_VERSION=1 git push',
    ]);
  }
}

console.log(`[version-guard] ok - v${localVersion}`);
process.exit(0);
