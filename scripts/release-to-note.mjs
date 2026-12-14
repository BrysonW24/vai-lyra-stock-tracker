#!/usr/bin/env node
/**
 * `npm run release:to-note` - move an old-style version bump on this branch into a release note.
 *
 * Writes release-notes/<branch>.json from the RELEASES entries this branch added, then puts the
 * release files back as they were where the branch left main, so merging main cannot conflict on
 * them. Review and commit the result. On a branch stacked on another, pass the parent:
 *   npm run release:to-note -- --base origin/<parent-branch>
 * More than one new entry is refused, because a parent's entry would be released twice. If they are
 * all this branch's own, say so with --all.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { NOTES_DIR, parseNote, releaseEntries } from './lib/release-notes.mjs';
import { BUILD_HISTORY_RE } from './lib/release-files.mjs';

const git = (...args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
const stop = (message) => {
  console.error(`release:to-note: ${message}`);
  process.exit(1);
};

const baseFlag = process.argv.indexOf('--base');
const parent = baseFlag > -1 ? process.argv[baseFlag + 1] : 'origin/main';
const base = git('merge-base', 'HEAD', parent).trim();
const at = (ref, path) => git('show', `${ref}:${path}`);
const versionPath = 'src/lib/version.ts';

// Titles, not numbers: a branch's number is often one main has since given to something else.
const known = new Set([base, 'origin/main', parent].flatMap((ref) => releaseEntries(at(ref, versionPath)).map((e) => e.title)));
const mine = releaseEntries(readFileSync(versionPath, 'utf8')).filter((e) => !known.has(e.title)).reverse();
if (mine.length === 0) stop('this branch adds no RELEASES entry. Nothing to convert.');
if (mine.length > 1 && baseFlag === -1 && !process.argv.includes('--all')) {
  stop([
    `this branch adds ${mine.length} RELEASES entries:`,
    ...mine.map((e) => `  ${e.version}  ${e.title}`),
    'If some belong to the branch this one is stacked on, pass --base origin/<parent-branch>.',
    'If they are all this branch\'s own, pass --all.',
  ].join('\n'));
}

const slug = git('branch', '--show-current').trim().replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '') || 'branch';
const written = mine.map((entry, i) => {
  const path = `${NOTES_DIR}/${slug}${mine.length > 1 ? `-${i + 1}` : ''}.json`;
  const text = `${JSON.stringify({ title: entry.title, highlights: entry.highlights }, null, 2)}\n`;
  const { errors } = parseNote(text, path);
  if (errors.length) stop(`fix the entry first:\n  ${errors.join('\n  ')}`);
  return { path, text };
});

mkdirSync(NOTES_DIR, { recursive: true });
for (const { path, text } of written) writeFileSync(path, text);

writeFileSync(versionPath, at(base, versionPath));
writeFileSync('CHANGELOG.md', at(base, 'CHANGELOG.md'));
const version = (raw) => raw.match(/"version":\s*"([^"]+)"/)[1];
const pkg = readFileSync('package.json', 'utf8');
writeFileSync('package.json', pkg.replace(/("version":\s*")[^"]+(")/, `$1${version(at(base, 'package.json'))}$2`));
const baseBlock = at(base, 'README.md').match(BUILD_HISTORY_RE)?.[0];
if (baseBlock) {
  writeFileSync('README.md', readFileSync('README.md', 'utf8').replace(BUILD_HISTORY_RE, () => baseBlock));
}
// knowledge.json is built from the docs, README included, so rebuild it from what is now on disk.
if (existsSync('scripts/build-knowledge.mjs')) {
  execFileSync(process.execPath, ['scripts/build-knowledge.mjs'], { stdio: 'pipe' });
}

console.log(`release:to-note: wrote ${written.map((w) => w.path).join(', ')} and put the release files back.`);
console.log('Review the diff, then commit and push.');
