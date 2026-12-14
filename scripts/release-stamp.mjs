#!/usr/bin/env node
/**
 * `npm run release:stamp` - give every waiting release note its version number.
 *
 * Run on a clean checkout, just before a deploy. It moves to origin/main, writes one RELEASES
 * entry per note (oldest merge first) through the same generators as `npm run release`, deletes
 * the notes, and commits only release files.
 *
 *   default   pushes a release/stamp-* branch and opens a pull request: main only takes changes
 *             that way. A Production build refuses until that pull request is merged.
 *   --push    for a repo without that rule: pushes the stamp commit straight to main, and starts
 *             again if main moved
 *   --help    says this and does nothing else
 *
 * With no waiting notes it does nothing.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { isNotePath, nextVersion, NOTES_DIR, parseNote, prependRelease } from './lib/release-notes.mjs';
import { newestRelease } from './lib/release-files.mjs';

const USAGE = `usage: npm run release:stamp [-- --push]
  Numbers every waiting release note and opens a pull request with the release files.
  A Production build refuses until that pull request is merged.
  --push  push the stamp commit straight to main instead (only where main accepts direct pushes)
  --pr    the default, still accepted`;
const args = process.argv.slice(2);
if (args.includes('--help') || args.includes('-h')) {
  console.log(USAGE);
  process.exit(0);
}
const unknown = args.filter((arg) => arg !== '--push' && arg !== '--pr');
if (unknown.length || (args.includes('--push') && args.includes('--pr'))) {
  console.error(`release:stamp: ${unknown.length ? `unknown argument ${unknown.join(' ')}` : 'pass --push or --pr, not both'}. Nothing was done.\n${USAGE}`);
  process.exit(1);
}
const PR = !args.includes('--push');
const RELEASE_FILES = ['src/lib/version.ts', 'package.json', 'CHANGELOG.md', 'README.md', 'src/lib/generated/knowledge.json'];

const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const stop = (message) => {
  console.error(`release:stamp: ${message}`);
  process.exit(1);
};
const node = (script) => execFileSync(process.execPath, [join('scripts', script)], { stdio: 'pipe' });

/** Waiting notes on the checked-out main, in the order they reached it. */
function waitingNotes() {
  const present = git('ls-files', NOTES_DIR).split('\n').filter(isNotePath);
  const added = git('log', '--first-parent', '--diff-merges=first-parent', '--reverse', '--no-renames',
    '--diff-filter=A', '--name-only', '--format=', 'HEAD', '--', NOTES_DIR).split('\n').filter(Boolean);
  const order = (path) => added.lastIndexOf(path);
  return present.sort((a, b) => order(a) - order(b) || a.localeCompare(b));
}

/** Write the release files for the waiting notes and commit them. Returns the versions written. */
function stamp() {
  const paths = waitingNotes();
  if (paths.length === 0) return [];
  const parsed = paths.map((path) => ({ path, ...parseNote(readFileSync(path, 'utf8'), path) }));
  const problems = parsed.flatMap((p) => p.errors);
  if (problems.length) stop(`fix these notes first:\n  ${problems.join('\n  ')}`);

  const date = new Intl.DateTimeFormat('en-CA', { timeZone: 'Australia/Sydney' }).format(new Date());
  const versions = [];
  for (const { note } of parsed) {
    const src = readFileSync('src/lib/version.ts', 'utf8');
    const version = nextVersion(newestRelease(src).version, note.bump);
    writeFileSync('src/lib/version.ts', prependRelease(src, { ...note, version, date }));
    node('release.mjs');
    versions.push(version);
  }
  node('build-content.mjs');
  git('rm', '-q', '--', ...paths);

  const touched = git('diff', '--name-only', '--no-renames', 'HEAD').split('\n').filter(Boolean);
  const strays = touched.filter((path) => !RELEASE_FILES.includes(path) && !paths.includes(path));
  if (strays.length) stop(`the generators also changed ${strays.join(', ')}. main is out of step; fix that in a pull request first.`);

  git('add', '--', ...RELEASE_FILES);
  git('commit', '-q', '-m', `chore(release): stamp ${span(versions)}`);
  return versions;
}

const span = (versions) => (versions.length === 1 ? `v${versions[0]}` : `v${versions[0]} to v${versions.at(-1)}`);

/** A stamp branch on origin that main does not hold yet, if any. */
function openStampBranch() {
  for (const line of git('ls-remote', 'origin', 'refs/heads/release/stamp-*').split('\n').filter(Boolean)) {
    const [sha, ref] = line.split('\t');
    const merged = spawnSync('git', ['merge-base', '--is-ancestor', sha, 'origin/main']).status === 0;
    if (!merged) return ref.replace('refs/heads/', '');
  }
  return null;
}

if (git('status', '--porcelain', '--untracked-files=no')) stop('the checkout has uncommitted changes. Use a clean one.');

for (let attempt = 1; attempt <= 3; attempt++) {
  git('fetch', '-q', 'origin', 'main');
  if (PR) {
    const open = openStampBranch();
    if (open) stop(`${open} is already waiting. Merge it (or delete it) before stamping again.`);
  }
  git('checkout', '-q', '--detach', 'origin/main');
  const versions = stamp();
  if (versions.length === 0) {
    console.log('release:stamp: no waiting release notes. Nothing to do.');
    process.exit(0);
  }

  if (PR) {
    const branch = `release/stamp-v${versions.at(-1)}`;
    git('push', '-q', 'origin', `HEAD:refs/heads/${branch}`);
    const url = execFileSync('gh', ['pr', 'create', '--base', 'main', '--head', branch,
      '--title', `release: stamp ${span(versions)}`,
      '--body', 'Release files only, written by `npm run release:stamp`. A Production build refuses until this is merged. Merge, then deploy the merge commit.'], { encoding: 'utf8' }).trim();
    console.log(`release:stamp: ${span(versions)} - ${url}`);
    console.log('release:stamp: a Production build refuses until that pull request is merged. Merge it, fetch main, then deploy. If another note has merged meanwhile, stamp again first.');
    process.exit(0);
  }

  const before = git('rev-parse', 'origin/main');
  const pushed = spawnSync('git', ['push', '-q', 'origin', 'HEAD:refs/heads/main'], { encoding: 'utf8' });
  if (pushed.status === 0) {
    console.log(`release:stamp: ${span(versions)} is on main at ${git('rev-parse', 'HEAD')}`);
    process.exit(0);
  }
  git('fetch', '-q', 'origin', 'main');
  if (git('rev-parse', 'origin/main') === before) stop(`the push to main was refused:\n${pushed.stderr}`);
  console.log('release:stamp: main moved while stamping; starting again from it.');
}
stop('main kept moving. Try again.');
