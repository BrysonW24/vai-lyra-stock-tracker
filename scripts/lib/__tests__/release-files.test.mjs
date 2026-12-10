import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  BUILD_HISTORY_RE,
  buildHistoryBlock,
  changelogSection,
  compileJsonl,
  listReleases,
  manifestText,
  newestRelease,
} from '../release-files.mjs';

// Row 314: the committed generated files must equal what the generators write from their sources.
// Runs in `npm test`, no CI job needed. When one fails, run `npm run content:build` (README, content
// JSON, companion) or `npm run release` (package.json, CHANGELOG) and commit the result.

const root = join(import.meta.dirname, '..', '..', '..');
const read = (...p) => readFileSync(join(root, ...p), 'utf8');
const versionSrc = read('src', 'lib', 'version.ts');

describe('release files match src/lib/version.ts', () => {
  const head = newestRelease(versionSrc);

  it('parses the newest release', () => {
    expect(head).not.toBeNull();
    expect(listReleases(versionSrc)[0].version).toBe(head.version);
  });

  it('package.json carries the newest version', () => {
    expect(JSON.parse(read('package.json')).version).toBe(head.version);
  });

  it('CHANGELOG has the newest section exactly as `npm run release` writes it', () => {
    expect(read('CHANGELOG.md')).toContain(changelogSection(head));
  });

  it('CHANGELOG has a section for every release', () => {
    const changelog = read('CHANGELOG.md');
    const missing = listReleases(versionSrc)
      .map((r) => r.version)
      .filter((v) => !changelog.includes(`## [${v}]`));
    expect(missing).toEqual([]);
  });

  it('README build history is the generated block, with a line for every release', () => {
    const readme = read('README.md');
    const committed = readme.match(BUILD_HISTORY_RE)?.[0];
    expect(committed, 'README.md has no BUILD-HISTORY markers').toBeDefined();
    expect(committed).toBe(buildHistoryBlock(versionSrc));
  });
});

describe('content JSON matches content/*.jsonl', () => {
  const contentDir = join(root, 'content');
  const files = existsSync(contentDir) ? readdirSync(contentDir).filter((f) => f.endsWith('.jsonl')).sort() : [];

  it.each(files)('%s', (file) => {
    const domain = file.replace(/\.jsonl$/, '');
    expect(read('src', 'lib', 'generated', `${domain}.json`)).toBe(compileJsonl(read('content', file), file).text);
  });

  it('manifest lists every content domain', () => {
    if (files.length === 0) return;
    expect(read('src', 'lib', 'generated', 'manifest.json')).toBe(manifestText(files));
  });
});

describe('served Setup Companion matches its source', () => {
  it('public/setup-companion.html equals docs/onboarding/setup-companion.html', () => {
    if (!existsSync(join(root, 'docs', 'onboarding', 'setup-companion.html'))) return;
    expect(read('public', 'setup-companion.html')).toBe(read('docs', 'onboarding', 'setup-companion.html'));
  });
});
