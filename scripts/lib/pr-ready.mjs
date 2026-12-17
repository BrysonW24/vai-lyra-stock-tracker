/**
 * One line that says whether a pull request is ready, so every READY and every verdict can quote it.
 *
 * A pull request that conflicts with main gets NO CI run, and `gh pr checks` then prints "no checks":
 * easy to misread as "nothing failed". So this reads the merge state, the head sha and every job, and
 * treats anything missing, pending or red as not ready. Pure: the gh JSON comes in, a verdict goes out.
 */

/** The jobs CI must have run on a pull request. A missing one is a problem, not a pass. */
export const EXPECTED_JOBS = ['frontend', 'e2e', 'worker', 'migrations-from-zero', 'version-guard'];

const PASS = new Set(['SUCCESS', 'NEUTRAL', 'SKIPPED']);

/** pass | fail | pending for one check-run or status-context entry of gh's statusCheckRollup. */
export function checkResult(check) {
  if (check.__typename === 'StatusContext' || (check.state && !check.status)) {
    if (check.state === 'SUCCESS') return 'pass';
    return check.state === 'PENDING' || check.state === 'EXPECTED' ? 'pending' : 'fail';
  }
  if (check.status !== 'COMPLETED') return 'pending';
  if (PASS.has(String(check.conclusion).toUpperCase())) return check.conclusion === 'SKIPPED' ? 'skip' : 'pass';
  return 'fail';
}

function nameOf(check) {
  return check.name ?? check.context ?? 'unnamed';
}

/**
 * @param view  gh pr view --json number,state,mergeable,mergeStateStatus,headRefOid,statusCheckRollup
 * @param opts  { sha?: string, expected?: string[] }  sha: the head the caller is vouching for
 * @returns { ok: boolean, line: string, problems: string[] }
 */
export function summarise(view, opts = {}) {
  const expected = opts.expected ?? EXPECTED_JOBS;
  const problems = [];
  const head = String(view.headRefOid ?? '');
  const state = String(view.state ?? 'UNKNOWN').toUpperCase();
  const mergeable = String(view.mergeable ?? 'UNKNOWN').toUpperCase();

  if (state !== 'OPEN') problems.push(`pull request is ${state.toLowerCase()}`);
  if (mergeable === 'CONFLICTING') problems.push('conflicts with main, so CI did not run');
  else if (mergeable !== 'MERGEABLE') problems.push(`mergeable state is ${mergeable.toLowerCase()}`);
  if (opts.sha && opts.sha !== head) problems.push(`head is ${head.slice(0, 8)}, not the ${opts.sha.slice(0, 8)} being vouched for`);

  // A rerun lists a job twice: the last entry is the current one.
  const byName = new Map();
  for (const check of view.statusCheckRollup ?? []) byName.set(nameOf(check), checkResult(check));
  if (byName.size === 0) problems.push('no checks at all');
  if (byName.size > 0) {
    for (const name of expected) {
      if (!byName.has(name)) problems.push(`job ${name} is missing`);
    }
  }
  for (const [name, result] of byName) {
    if (result === 'fail') problems.push(`job ${name} failed`);
    if (result === 'pending') problems.push(`job ${name} has not finished`);
  }

  const jobs = [...byName].sort(([a], [b]) => a.localeCompare(b)).map(([name, result]) => `${name}=${result}`).join(' ') || 'none';
  const ok = problems.length === 0;
  const line = `PR #${view.number} head=${head || 'unknown'} ${state.toLowerCase()} ${mergeable.toLowerCase()}/${String(view.mergeStateStatus ?? 'unknown').toLowerCase()} jobs: ${jobs} => ${ok ? 'GREEN' : `NOT READY (${problems.join('; ')})`}`;
  return { ok, line, problems };
}
