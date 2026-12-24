#!/usr/bin/env node
/**
 * Chooses what the nightly walk follows: the code that is live, so a green night speaks for what readers have.
 *
 * Production is only ever built from a commit with no release note waiting (scripts/check-stamped.mjs), so the live code
 * is the newest such commit on main that carries the version the live site reports. A night counts only when that commit
 * was found and has the walk in it. Otherwise this checkout is walked and the report says why the night does not count.
 * It reads one public address, /api/health, and nothing else of the live site.
 */
import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { isNotePath } from '../../scripts/lib/release-notes.mjs';

/** `commits` are main's, newest first, each as { sha, waiting, version(), walks() }: the last two are read only when needed. */
export function choose(commits, live) {
  const here = commits[0].sha;
  if (!/^\d+\.\d+\.\d+$/.test(live ?? '')) return { sha: here, counts: false, why: 'the live site did not say its version' };
  const released = commits.find((commit) => !commit.waiting && commit.version() === live);
  if (!released) return { sha: here, counts: false, why: `no commit on main is version ${live} with every release note stamped` };
  if (!released.walks()) return { sha: here, counts: false, why: `the live version, ${live}, is from before this walk` };
  return { sha: released.sha, counts: true, why: `it walked ${live}, the version that is live` };
}

const git = (...args) => execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
const has = (sha, file) => git('ls-tree', '--name-only', sha, file) !== '';

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const live = await fetch('https://lyra.vivacityai.com.au/api/health', { signal: AbortSignal.timeout(20_000) })
    .then((answer) => answer.json()).then((health) => health.version, () => null);
  const commits = git('rev-list', '--first-parent', '--max-count=300', 'HEAD').split('\n').map((sha) => ({
    sha,
    get waiting() { return git('ls-tree', '--name-only', sha, 'release-notes/').split('\n').some(isNotePath); },
    version: () => JSON.parse(git('show', `${sha}:package.json`)).version,
    walks: () => has(sha, 'tests/walk/live.mjs'),
  }));
  const chosen = choose(commits, live);
  console.log(`${chosen.sha}\n${chosen.counts ? 'Can count' : 'Cannot count'}: ${chosen.why}.`);
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `sha=${chosen.sha}\ncounts=${chosen.counts}\nwhy=${chosen.why}\n`);
}
