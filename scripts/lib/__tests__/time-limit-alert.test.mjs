/** The owner hears about a scheduled job stopped at its time limit, and not about one stopped on purpose. */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { timeLimitAlert } from '../time-limit-alert.mjs';

const repo = 'owner/repo';
const url = 'https://github.com/owner/repo/actions/runs/7';
// The notes GitHub left on real runs of this repository: at the limit, by hand, and replaced.
const LIMIT = 'The job has exceeded the maximum execution time of 15m0s';
const BY_HAND = 'The run was canceled by @someone.';
const REPLACED = 'Canceling since a higher priority waiting request for deploy-smoke exists';
const ENDED = 'The operation was canceled.';

/** GitHub, answering for one run. `jobs` is [name, conclusion, notes]; notes can be a function of the read. */
function github(jobs) {
  const reads = {};
  return vi.fn(async (path) => {
    if (path === `/repos/${repo}/actions/runs/7`) return { name: 'Hourly Stock Scanner', html_url: url };
    if (path.startsWith(`/repos/${repo}/actions/runs/7/jobs`)) return { jobs: jobs.map(([name, conclusion], id) => ({ id, name, conclusion })) };
    const id = Number(/check-runs\/(\d+)\/annotations/.exec(path)[1]);
    reads[id] = (reads[id] ?? 0) + 1;
    const notes = jobs[id][2];
    return (typeof notes === 'function' ? notes(reads[id]) : notes).map((message) => ({ message }));
  });
}
const ask = (jobs, wait) => timeLimitAlert({ get: github(jobs), repo, runId: '7', wait });

describe('a run that was stopped', () => {
  it('names the job, its limit and the run when the time limit stopped it', async () => {
    expect(await ask([['scan', 'cancelled', [LIMIT, ENDED]]])).toBe(`Hourly Stock Scanner: stopped at its time limit: scan (15m0s). ${url}`);
  });

  it('names only the jobs that met the limit', async () => {
    const line = await ask([['prices', 'success', []], ['scan', 'cancelled', [LIMIT]], ['tell', 'skipped', []], ['tidy', 'cancelled', [ENDED]]]);
    expect(line).toBe(`Hourly Stock Scanner: stopped at its time limit: scan (15m0s). ${url}`);
  });

  it('names both when two jobs of one run met their limits', async () => {
    const line = await ask([['scan', 'cancelled', [LIMIT]], ['labels', 'cancelled', ['The job has exceeded the maximum execution time of 20m0s']]]);
    expect(line).toBe(`Hourly Stock Scanner: stopped at its time limit: scan (15m0s), labels (20m0s). ${url}`);
  });

  it('still tells the owner when GitHub calls it timed out, with no limit in the note', async () => {
    expect(await ask([['scan', 'timed_out', []]])).toBe(`Hourly Stock Scanner: stopped at its time limit: scan. ${url}`);
  });

  it.each([['by hand', BY_HAND], ['for a newer run', REPLACED]])('says nothing about a run stopped %s', async (_how, note) => {
    const wait = vi.fn(async () => {});
    expect(await ask([['scan', 'cancelled', [note, ENDED]]], wait)).toBe('');
    expect(wait).not.toHaveBeenCalled();
  });

  it('says nothing when no job was stopped', async () => {
    expect(await ask([['scan', 'skipped', []]])).toBe('');
    expect(await ask([])).toBe('');
  });

  it('looks once more when the notes are late', async () => {
    const late = (note) => (read) => (read === 1 ? [] : [note]);
    expect(await ask([['scan', 'cancelled', late(LIMIT)]])).toContain('stopped at its time limit: scan');
    expect(await ask([['scan', 'cancelled', late(BY_HAND)]])).toBe('');
  });

  it('tells the owner, without naming a cause, when GitHub gives no reason', async () => {
    expect(await ask([['scan', 'cancelled', [ENDED]]])).toBe(`Hourly Stock Scanner: stopped before it finished, and GitHub gives no reason: scan. ${url}`);
  });

  it('fails when GitHub cannot be read, so the workflow sends the plain message', async () => {
    await expect(timeLimitAlert({ get: async () => { throw new Error('GitHub 502'); }, repo, runId: '7' })).rejects.toThrow('GitHub 502');
  });
});

describe('the list of workflows', () => {
  it('has every scheduled workflow that alerts the owner, under the name GitHub knows it by', () => {
    const dir = join(process.cwd(), '.github/workflows');
    const files = readdirSync(dir).filter((file) => /\.ya?ml$/.test(file)).map((file) => ({ file, text: readFileSync(join(dir, file), 'utf8') }));
    const alerting = files
      // No Dead Ends tells the owner itself when a part of it was stopped.
      .filter(({ file, text }) => file !== 'no-dead-ends.yml' && /^ {2}schedule:/m.test(text) && text.includes('/actions/notify-failure'))
      .map(({ text }) => /^name:\s*(.+?)\s*$/m.exec(text)[1]);
    const own = files.find(({ file }) => file === 'time-limit-alert.yml').text;
    const listed = [...own.split(/^ {4}workflows:\n/m)[1].split(/\n\n/)[0].matchAll(/^ {6}- (.+)$/gm)].map((line) => line[1]);
    expect(alerting.length).toBeGreaterThan(0);
    expect([...listed].sort()).toEqual([...alerting].sort());
  });
});
