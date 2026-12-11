import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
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

// knowledge.json and the harness map come from their own generators, which write straight into the
// repo. Run each on a copy of its sources in a scratch folder and compare with the committed output.
describe('knowledge and harness map match their sources', () => {
  /** Runs a generator on a copy of its sources and returns the named outputs as text. */
  const runInCopy = (script, sources, outputs) => {
    const dir = mkdtempSync(join(tmpdir(), 'lyra-gen-'));
    try {
      for (const rel of [`scripts/${script}`, ...sources]) {
        if (!existsSync(join(root, rel))) continue;
        mkdirSync(dirname(join(dir, rel)), { recursive: true });
        copyFileSync(join(root, rel), join(dir, rel));
      }
      mkdirSync(join(dir, 'src', 'lib', 'generated'), { recursive: true });
      mkdirSync(join(dir, 'public'), { recursive: true });
      execFileSync(process.execPath, [join(dir, 'scripts', script)], { cwd: dir, stdio: 'pipe' });
      return Object.fromEntries(outputs.map((rel) => [rel, readFileSync(join(dir, rel), 'utf8')]));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  };

  it('src/lib/generated/knowledge.json', () => {
    const script = read('scripts', 'build-knowledge.mjs');
    const list = script.match(/const SOURCES = \[([\s\S]*?)\];/)?.[1] ?? '';
    const sources = [...list.matchAll(/^\s*'([^']+)'/gm)].map((m) => m[1]);
    expect(sources.length).toBeGreaterThan(0);
    const rel = 'src/lib/generated/knowledge.json';
    expect(read(rel)).toBe(runInCopy('build-knowledge.mjs', sources, [rel])[rel]);
  });

  it('src/lib/generated/harness-map.json and public/harness-map.html', () => {
    const outputs = ['src/lib/generated/harness-map.json', 'public/harness-map.html'];
    const fresh = runInCopy('build-harness-map.mjs', ['SKILL-CHAIN.md', 'HARNESS.md'], outputs);
    for (const rel of outputs) expect(read(rel), rel).toBe(fresh[rel]);
  });
});
