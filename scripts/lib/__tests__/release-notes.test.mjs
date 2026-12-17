import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { nextVersion, parseNote, prependRelease, releaseEntries } from '../release-notes.mjs';
import { buildHistoryBlock, changelogSection, listReleases, newestRelease } from '../release-files.mjs';

// Release notes: a pull request records its release in its own file, and `npm run release:stamp`
// numbers the waiting files on main. Every test here runs the real scripts in throwaway git repos.

const root = join(import.meta.dirname, '..', '..', '..');
const SCRIPTS = [
  'check-version-bump.mjs', 'check-stamped.mjs', 'release.mjs', 'release-stamp.mjs', 'release-to-note.mjs',
  'build-content.mjs', 'build-knowledge.mjs', 'build-harness-map.mjs',
  'lib/gate-logic.mjs', 'lib/release-notes.mjs', 'lib/release-files.mjs',
];
/** A file as committed in a repo: what the scripts actually landed, not what is lying on disk. */
const committed = (cwd, path) => execFileSync('git', ['show', `HEAD:${path}`], { cwd, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
// The docs the knowledge builder needs, taken from the sources its committed output names.
const KNOWLEDGE_SOURCES = [...new Set(JSON.parse(committed(root, 'src/lib/generated/knowledge.json')).chunks.map((c) => c.source ?? c.path ?? c.doc))];

const made = [];
afterEach(() => {
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
});

const cleanEnv = (extra = {}) => ({
  ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_') && !['VD_SKIP_VERSION', 'VERCEL_ENV'].includes(k))),
  GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.test', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.test',
  GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1',
  ...extra,
});

function world() {
  const dir = mkdtempSync(join(tmpdir(), 'lyra-notes-'));
  made.push(dir);
  const origin = join(dir, 'origin.git');
  const repo = join(dir, 'repo');
  const bin = join(dir, 'bin');
  const git = (...args) => execFileSync('git', args, { cwd: repo, env: cleanEnv(), encoding: 'utf8', stdio: 'pipe' }).trim();
  const write = (path, text) => {
    mkdirSync(dirname(join(repo, path)), { recursive: true });
    writeFileSync(join(repo, path), text);
  };
  const read = (path) => committed(repo, path);
  const untouched = (path) => git('status', '--porcelain', '--', path) === '';
  const node = (script, args = [], env = {}) =>
    spawnSync(process.execPath, [`scripts/${script}`, ...args], {
      cwd: repo, env: cleanEnv({ PATH: `${bin}${delimiter}${process.env.PATH}`, ...env }), encoding: 'utf8',
    });

  mkdirSync(bin, { recursive: true });
  writeFileSync(join(bin, 'gh'), '#!/bin/sh\necho https://github.test/pull/7\n');
  chmodSync(join(bin, 'gh'), 0o755);
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', origin], { env: cleanEnv() });
  execFileSync('git', ['clone', '-q', origin, repo], { env: cleanEnv(), stdio: 'pipe' });
  git('checkout', '-q', '-b', 'main');

  for (const script of SCRIPTS) {
    mkdirSync(dirname(join(repo, 'scripts', script)), { recursive: true });
    copyFileSync(join(root, 'scripts', script), join(repo, 'scripts', script));
  }
  for (const source of KNOWLEDGE_SOURCES) write(source, `# ${source}\n\nA page.\n`);
  write('README.md', '# Readme\n\n<!-- BUILD-HISTORY:START -->\n<!-- BUILD-HISTORY:END -->\n');
  write('content/.keep', '');
  write('SKILL-CHAIN.md', '# Chains\n');
  write('HARNESS.md', '# Harness\n');
  write('public/.keep', '');
  write('release-notes/README.md', 'Notes.\n');
  write('package.json', '{\n  "name": "fixture",\n  "version": "1.0.0"\n}\n');
  write('CHANGELOG.md', '# Changelog\n\n## [Unreleased]\n\n## [1.0.0] - 2026-01-01\n\nStart.\n\n[Unreleased]: x\n');
  write('src/lib/version.ts', "export const RELEASES: Release[] = [\n  {\n    version: '1.0.0',\n    date: '2026-01-01',\n    title: 'Start',\n    highlights: [\n      'It starts.',\n    ],\n  },\n];\n");
  const built = node('build-content.mjs');
  expect(built.status, `${built.stdout}${built.stderr}`).toBe(0);
  git('add', '-A');
  git('commit', '-q', '-m', 'start');
  git('push', '-q', 'origin', 'main');

  const note = (title, extra = {}) => `${JSON.stringify({ title, highlights: [`${title}.`], ...extra })}\n`;
  /** A branch off `from` with a shippable change and, unless told not to, its own note. */
  const branch = (name, { from = 'main', title = name, withNote = true } = {}) => {
    git('checkout', '-q', '-b', name, from);
    write(`src/${name}.ts`, `export const ${name} = 1;\n`);
    if (withNote) write(`release-notes/${name}.json`, note(title));
    git('add', '-A');
    git('commit', '-q', '-m', name);
  };
  /** An old-style release on the current branch: a RELEASES entry and the generated files. */
  const bump = (version, title) => {
    write('src/lib/version.ts', prependRelease(read('src/lib/version.ts'), { version, date: '2026-01-02', title, highlights: [`${title}.`] }));
    expect(node('release.mjs').status).toBe(0);
    expect(node('build-content.mjs').status).toBe(0);
    git('add', '-A');
    git('commit', '-q', '-m', `release ${version}`);
  };
  const merge = (name) => {
    git('checkout', '-q', 'main');
    git('pull', '-q', '--ff-only', 'origin', 'main');
    git('merge', '-q', '--no-ff', '-m', `merge ${name}`, name);
    git('push', '-q', 'origin', 'main');
  };
  const onMain = () => {
    git('fetch', '-q', 'origin');
    git('checkout', '-q', 'main');
    git('reset', '-q', '--hard', 'origin/main');
  };
  return { dir, origin, repo, git, write, read, untouched, node, note, branch, bump, merge, onMain };
}

const entries = (w) => releaseEntries(w.read('src/lib/version.ts')).map((e) => [e.version, e.title]);
const output = (run) => `${run.stdout}${run.stderr}`;

/** Every release file says the same thing, as release-files.test.mjs requires of the real repo. */
function expectConsistent(w) {
  const version = w.read('src/lib/version.ts');
  expect(JSON.parse(w.read('package.json')).version).toBe(newestRelease(version).version);
  expect(w.read('CHANGELOG.md')).toContain(changelogSection(newestRelease(version)));
  for (const { version: v } of listReleases(version)) expect(w.read('CHANGELOG.md')).toContain(`## [${v}]`);
  expect(w.read('README.md')).toContain(buildHistoryBlock(version));
  // Rebuilding the knowledge file from what was committed changes nothing.
  expect(w.node('build-knowledge.mjs').status).toBe(0);
  expect(w.untouched('src/lib/generated/knowledge.json')).toBe(true);
}

describe('a release note', () => {
  it('is accepted with a title and lines, minor by default', () => {
    expect(parseNote('{"title":"T","highlights":["A."]}').note).toEqual({ title: 'T', highlights: ['A.'], bump: 'minor' });
    expect([nextVersion('0.303.0'), nextVersion('0.303.0', 'patch')]).toEqual(['0.304.0', '0.303.1']);
  });

  it.each([
    ['not JSON', '{'],
    ['no title', '{"highlights":["A."]}'],
    ['no lines', '{"title":"T","highlights":[]}'],
    ['an empty line', '{"title":"T","highlights":[" "]}'],
    ['two lines in one', '{"title":"T","highlights":["A\\nB"]}'],
    ['an em dash', `{"title":"T — U","highlights":["A."]}`],
    ['a closing bracket', '{"title":"T","highlights":["The list] ends."]}'],
    ['a version of its own', '{"title":"T","highlights":["A."],"version":"9.9.9"}'],
    ['a major bump', '{"title":"T","highlights":["A."],"bump":"major"}'],
  ])('is refused with %s', (_why, text) => {
    const { note, errors } = parseNote(text);
    expect(note).toBeNull();
    expect(errors.length).toBeGreaterThan(0);
  });

  it('survives the trip into version.ts with quotes and backslashes', () => {
    const src = prependRelease('export const RELEASES: Release[] = [\n];\n', {
      version: '1.1.0', date: '2026-01-02', title: "It's a \\ test", highlights: ["Don't [stop."],
    });
    expect(releaseEntries(src)).toEqual([{ version: '1.1.0', title: "It's a \\ test", highlights: ["Don't [stop."] }]);
    expect(newestRelease(src).highlights).toEqual(["Don't [stop."]);
  });
});

describe('the guard on a pull request', () => {
  const guard = (w) => w.node('check-version-bump.mjs');

  it('blocks shippable code with no note and no bump', () => {
    const w = world();
    w.branch('bare', { withNote: false });
    const run = guard(w);
    expect(run.status).toBe(1);
    expect(output(run)).toContain('no release note');
  });

  it('passes shippable code with a note, and the old version bump', () => {
    const w = world();
    w.branch('noted');
    expect(guard(w).status).toBe(0);
    w.git('checkout', '-q', 'main');
    w.branch('old', { withNote: false });
    w.bump('1.1.0', 'Old way');
    expect(guard(w).status).toBe(0);
  });

  it('passes a change that ships nothing', () => {
    const w = world();
    w.git('checkout', '-q', '-b', 'docs');
    w.write('docs/x.md', 'x\n');
    w.git('add', '-A');
    w.git('commit', '-q', '-m', 'docs');
    expect(guard(w).status).toBe(0);
  });

  it('blocks an invalid note and a version that moves backwards', () => {
    const w = world();
    w.branch('broken', { withNote: false });
    w.write('release-notes/broken.json', '{"title":""}');
    w.git('add', '-A');
    w.git('commit', '-q', '-m', 'bad note');
    expect(output(guard(w))).toContain('not valid');
    w.git('checkout', '-q', 'main');
    w.branch('back', { withNote: false });
    w.bump('0.9.0', 'Backwards');
    const run = guard(w);
    expect(run.status).toBe(1);
    expect(output(run)).toContain('backwards');
  });

  it("does not let another change's waiting note cover this one, or be dropped", () => {
    const w = world();
    w.branch('first');
    w.merge('first');
    w.branch('second', { withNote: false });
    expect(guard(w).status).toBe(1);
    w.git('rm', '-q', 'release-notes/first.json');
    w.git('commit', '-q', '-m', 'drop');
    expect(output(guard(w))).toContain('without releasing it');
    w.write('release-notes/second.json', w.note('Undid the first'));
    w.git('add', '-A');
    w.git('commit', '-q', '-m', 'say so');
    expect(guard(w).status).toBe(0);
  });
});

describe('release:stamp', () => {
  it.each([['--help'], ['-h'], ['--dry-run'], ['--push', '--pr']])('does nothing but explain itself for %s', (...args) => {
    const w = world();
    w.branch('one', { withNote: true });
    w.merge('one');
    const before = w.git('rev-parse', 'HEAD');
    const run = w.node('release-stamp.mjs', args);
    expect(run.status).toBe(args[0] === '--help' || args[0] === '-h' ? 0 : 1);
    expect(output(run)).toContain('usage:');
    expect(w.git('rev-parse', 'HEAD')).toBe(before);
    expect(w.git('ls-remote', 'origin', 'refs/heads/release/stamp-*')).toBe('');
  });

  it('numbers notes in the order they were merged and keeps the release files in step', () => {
    const w = world();
    w.branch('zeta', { title: 'Merged first' });
    w.merge('zeta');
    w.git('checkout', '-q', 'main');
    w.branch('alpha', { title: 'Merged second' });
    w.merge('alpha');

    const run = w.node('release-stamp.mjs', ['--push']);
    expect(run.status, output(run)).toBe(0);
    w.onMain();
    expect(entries(w)).toEqual([['1.2.0', 'Merged second'], ['1.1.0', 'Merged first'], ['1.0.0', 'Start']]);
    expect(existsSync(join(w.repo, 'release-notes/zeta.json'))).toBe(false);
    expect(existsSync(join(w.repo, 'release-notes/README.md'))).toBe(true);
    expectConsistent(w);

    const head = w.git('rev-parse', 'origin/main');
    expect(output(w.node('release-stamp.mjs', ['--push']))).toContain('Nothing to do');
    w.git('fetch', '-q', 'origin');
    expect(w.git('rev-parse', 'origin/main')).toBe(head);
  });

  it('opens a pull request by default, leaves main alone, and will not open a second', () => {
    const w = world();
    w.branch('one');
    w.merge('one');
    const head = w.git('rev-parse', 'origin/main');

    const run = w.node('release-stamp.mjs');
    expect(run.status, output(run)).toBe(0);
    expect(run.stdout).toContain('https://github.test/pull/7');
    w.git('fetch', '-q', 'origin');
    expect(w.git('rev-parse', 'origin/main')).toBe(head);
    expect(w.git('show', 'origin/release/stamp-v1.1.0:package.json')).toContain('"version": "1.1.0"');
    expect(output(w.node('release-stamp.mjs'))).toContain('already waiting');

    w.merge('origin/release/stamp-v1.1.0');
    expect(output(w.node('release-stamp.mjs'))).toContain('Nothing to do');
  });

  it('starts again from the new main when someone merged while it was stamping', () => {
    const w = world();
    w.branch('one');
    w.merge('one');
    w.git('checkout', '-q', 'main');
    w.branch('late', { title: 'Arrived mid-stamp' });
    w.git('push', '-q', 'origin', 'late');
    // A hook that merges `late` into main just before the first stamp push lands.
    const other = join(w.dir, 'other');
    execFileSync('git', ['clone', '-q', w.origin, other], { env: cleanEnv(), stdio: 'pipe' });
    mkdirSync(join(w.dir, 'hooks'));
    writeFileSync(join(w.dir, 'hooks', 'pre-push'), `#!/bin/sh\n[ -e "${w.dir}/moved" ] && exit 0\ntouch "${w.dir}/moved"\ncd "${other}" || exit 1\nunset GIT_DIR\ngit merge -q --no-ff -m late origin/late && git push -q origin main\n`);
    chmodSync(join(w.dir, 'hooks', 'pre-push'), 0o755);
    w.git('config', 'core.hooksPath', join(w.dir, 'hooks'));

    const run = w.node('release-stamp.mjs', ['--push']);
    expect(run.status, output(run)).toBe(0);
    expect(run.stdout).toContain('starting again');
    w.onMain();
    expect(entries(w).slice(0, 2)).toEqual([['1.2.0', 'Arrived mid-stamp'], ['1.1.0', 'one']]);
    expectConsistent(w);
  });

  it('stops when the push is refused and main has not moved', () => {
    const w = world();
    w.branch('one');
    w.merge('one');
    mkdirSync(join(w.dir, 'hooks'));
    writeFileSync(join(w.dir, 'hooks', 'pre-push'), '#!/bin/sh\nexit 1\n');
    chmodSync(join(w.dir, 'hooks', 'pre-push'), 0o755);
    w.git('config', 'core.hooksPath', join(w.dir, 'hooks'));
    const run = w.node('release-stamp.mjs', ['--push']);
    expect(run.status).toBe(1);
    expect(output(run)).toContain('refused');
  });
});

describe('a stacked pair, parent merged first', () => {
  it('releases each once: the parent note stays gone when the child merges', () => {
    const w = world();
    w.branch('parent');
    w.branch('child', { from: 'parent' });
    w.merge('parent');
    expect(w.node('release-stamp.mjs', ['--push']).status).toBe(0);
    w.merge('child');
    expect(existsSync(join(w.repo, 'release-notes/parent.json'))).toBe(false);
    expect(w.node('release-stamp.mjs', ['--push']).status).toBe(0);
    w.onMain();
    expect(entries(w)).toEqual([['1.2.0', 'child'], ['1.1.0', 'parent'], ['1.0.0', 'Start']]);
    expectConsistent(w);
  });

  it('converts an old-style child after its old-style parent merged, keeping the parent release', () => {
    const w = world();
    w.branch('parent', { withNote: false });
    w.bump('1.1.0', 'The parent');
    w.branch('child', { from: 'parent', withNote: false });
    w.bump('1.2.0', 'The child');
    w.merge('parent');
    w.git('checkout', '-q', 'child');

    const run = w.node('release-to-note.mjs');
    expect(run.status, output(run)).toBe(0);
    w.git('add', '-A');
    w.git('commit', '-q', '-m', 'to note');
    expect(JSON.parse(w.read('release-notes/child.json')).title).toBe('The child');
    expect(w.node('check-version-bump.mjs').status).toBe(0);
    w.merge('child');
    expect(entries(w)).toEqual([['1.1.0', 'The parent'], ['1.0.0', 'Start']]);
    expect(w.node('release-stamp.mjs', ['--push']).status).toBe(0);
    w.onMain();
    expect(entries(w)).toEqual([['1.2.0', 'The child'], ['1.1.0', 'The parent'], ['1.0.0', 'Start']]);
    expectConsistent(w);
  });
});

describe('release:to-note', () => {
  it('leaves an old-style branch that merges cleanly into a main that has moved', () => {
    const w = world();
    w.branch('old', { withNote: false });
    w.bump('1.1.0', 'My change');
    w.git('checkout', '-q', 'main');
    w.branch('other');
    w.merge('other');
    expect(w.node('release-stamp.mjs', ['--push']).status).toBe(0);
    w.git('checkout', '-q', 'old');

    const run = w.node('release-to-note.mjs');
    expect(run.status, output(run)).toBe(0);
    w.git('add', '-A');
    w.git('commit', '-q', '-m', 'to note');
    expect(w.git('diff', '--name-only', 'main...HEAD').split('\n').sort()).toEqual(['release-notes/old.json', 'src/old.ts']);
    w.merge('old');
    expect(w.node('release-stamp.mjs', ['--push']).status).toBe(0);
    w.onMain();
    expect(entries(w).slice(0, 2)).toEqual([['1.2.0', 'My change'], ['1.1.0', 'other']]);
    expectConsistent(w);
  });
});

describe('release:to-note on a child whose parent has not merged', () => {
  it('will not take the parent entry for its own without being told', () => {
    const w = world();
    w.branch('parent', { withNote: false });
    w.bump('1.1.0', 'The parent');
    w.branch('child', { from: 'parent', withNote: false });
    w.bump('1.2.0', 'The child');

    const unsure = w.node('release-to-note.mjs');
    expect(unsure.status).toBe(1);
    expect(output(unsure)).toContain('--base');
    expect(existsSync(join(w.repo, 'release-notes/child.json'))).toBe(false);

    const run = w.node('release-to-note.mjs', ['--base', 'parent']);
    expect(run.status, output(run)).toBe(0);
    w.git('add', '-A');
    w.git('commit', '-q', '-m', 'to note');
    expect(JSON.parse(w.read('release-notes/child.json')).title).toBe('The child');
    w.merge('parent');
    w.merge('child');
    expect(w.node('release-stamp.mjs', ['--push']).status).toBe(0);
    w.onMain();
    expect(entries(w)).toEqual([['1.2.0', 'The child'], ['1.1.0', 'The parent'], ['1.0.0', 'Start']]);
    expectConsistent(w);
  });
});

describe('the build', () => {
  it('refuses Production while a note is waiting, and only Production', () => {
    const w = world();
    const build = (env) => w.node('check-stamped.mjs', [], env).status;
    expect(build({ VERCEL_ENV: 'production' })).toBe(0);
    w.write('release-notes/x.json', w.note('X'));
    expect(build({ VERCEL_ENV: 'production' })).toBe(1);
    expect(build({ VERCEL_ENV: 'preview' })).toBe(0);
    expect(build({})).toBe(0);
  });

  it('stops the real prebuild command in Production before anything is built', () => {
    const w = world();
    w.write('release-notes/x.json', w.note('X'));
    w.write('src/lib/version.ts', w.read('src/lib/version.ts').replace('Start', 'Changed since the last build'));
    const prebuild = JSON.parse(execFileSync('npm', ['pkg', 'get', 'scripts.prebuild'], { cwd: root, encoding: 'utf8' }));
    const run = spawnSync(prebuild, { cwd: w.repo, env: cleanEnv({ VERCEL_ENV: 'production' }), shell: true, encoding: 'utf8' });
    expect(run.status).toBe(1);
    expect(w.untouched('README.md')).toBe(true);
  });
});
