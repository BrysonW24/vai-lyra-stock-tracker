#!/usr/bin/env node
/**
 * Content pipeline - compiles the agent-editable JSONL in content/ into importable
 * JSON in src/lib/generated/, so the app (incl. client components, which cannot read
 * the filesystem at runtime) can import it directly.
 *
 * One JSONL file per content domain, one record per line. To update a fact (e.g. an
 * IPO reference price) an agent or human edits ONE line in content/<domain>.jsonl and
 * re-runs this (it also runs automatically via predev / prebuild).
 *
 *   npm run content:build
 */
import { readFileSync, writeFileSync, readdirSync, mkdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BUILD_HISTORY_RE, buildHistoryBlock, compileJsonl, listReleases, manifestText } from './lib/release-files.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const contentDir = join(root, 'content');
const outDir = join(root, 'src', 'lib', 'generated');

if (!existsSync(contentDir)) {
  console.log('content: no content/ directory, nothing to build');
  process.exit(0);
}
mkdirSync(outDir, { recursive: true });

const files = readdirSync(contentDir).filter((f) => f.endsWith('.jsonl')).sort();
let total = 0;

for (const file of files) {
  const domain = file.replace(/\.jsonl$/, '');
  const raw = readFileSync(join(contentDir, file), 'utf8');
  let compiled;
  try {
    compiled = compileJsonl(raw, file);
  } catch (err) {
    console.error(err.message);
    process.exit(1);
  }
  const { records } = compiled;
  writeFileSync(join(outDir, `${domain}.json`), compiled.text);
  console.log(`content: ${domain} -> ${records.length} records`);
  total += records.length;
}

// Manifest so an agent can discover every content domain in a single read.
writeFileSync(
  join(outDir, 'manifest.json'),
  manifestText(files),
);
console.log(`content: ${files.length} domain(s), ${total} record(s) compiled`);

// The Setup Companion is authored once in docs/onboarding/ and SERVED from public/. Regenerate
// the served copy here so the two can never drift - no manual `cp`, no stale in-app companion.
const companionSrc = join(root, 'docs', 'onboarding', 'setup-companion.html');
const companionOut = join(root, 'public', 'setup-companion.html');
if (existsSync(companionSrc)) {
  const html = readFileSync(companionSrc, 'utf8');
  if (!existsSync(companionOut) || readFileSync(companionOut, 'utf8') !== html) {
    writeFileSync(companionOut, html);
    console.log('companion: public/setup-companion.html synced from docs/onboarding/');
  } else {
    console.log('companion: public copy already in sync');
  }
}


// The "features per build" table in README.md is generated from the SAME source of truth as
// the version badge and CHANGELOG (src/lib/version.ts RELEASES), between BUILD-HISTORY markers.
// A hand-pasted list would rot on the next release; this cannot - it refreshes on every
// predev / prebuild / pretype-check alongside the changelog it summarises.
{
  const verSrc = readFileSync(join(root, 'src', 'lib', 'version.ts'), 'utf8');
  const block = buildHistoryBlock(verSrc);
  const rels = listReleases(verSrc);
  const readmePath = join(root, 'README.md');
  const readme = readFileSync(readmePath, 'utf8');
  const re = BUILD_HISTORY_RE;
  if (!re.test(readme)) {
    console.log('build-history: BUILD-HISTORY markers not found in README.md - skipped');
  } else {
    const next = readme.replace(re, block);
    if (next !== readme) {
      writeFileSync(readmePath, next);
      console.log(`build-history: README.md updated (${rels.length} builds)`);
    } else {
      console.log('build-history: README.md already in sync');
    }
  }
}

// The knowledge pipeline rides the same hook (predev / prebuild / pretype-check), so the
// retrievable-docs layer can never go stale relative to the docs on disk. It runs after the README
// build history above because README.md is one of its sources; run first, it was a build behind.
await import('./build-knowledge.mjs');

// The nervous-system map (public/harness-map.html + src/lib/generated/harness-map.json) is
// generated from SKILL-CHAIN.md + HARNESS.md on the same hook, so the rails view can never
// drift from the rails themselves.
await import('./build-harness-map.mjs');
