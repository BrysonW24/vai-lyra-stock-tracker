/**
 * Was this scheduled run stopped at its time limit?
 *
 * GitHub ends a job that reaches `timeout-minutes` as `cancelled`, the same word it uses for a run
 * somebody stopped by hand and for one replaced by a newer run. What tells them apart is the note
 * GitHub leaves on the job, so this reads the notes of every cancelled job in the run.
 */
const LIMIT = /exceeded the maximum execution time(?: of (\w+))?/i;
// "The run was canceled by @name." and "Canceling since a higher priority waiting request for <group> exists"
const ON_PURPOSE = /\bcancell?ed by @|higher priority waiting request/i;

/** One line for the owner, or '' when the run was stopped on purpose or no job of it was cancelled. */
export async function timeLimitAlert({ get, repo, runId, wait = async () => {} }) {
  const run = await get(`/repos/${repo}/actions/runs/${runId}`);
  const { jobs } = await get(`/repos/${repo}/actions/runs/${runId}/jobs?per_page=100`);
  const stopped = jobs.filter((job) => job.conclusion === 'cancelled' || job.conclusion === 'timed_out');
  if (!stopped.length) return '';

  const read = () => Promise.all(stopped.map(async (job) => {
    const notes = await get(`/repos/${repo}/check-runs/${job.id}/annotations?per_page=100`);
    return { name: job.name, conclusion: job.conclusion, notes: notes.map((note) => note.message ?? '') };
  }));
  const atLimit = (job) => job.conclusion === 'timed_out' || job.notes.some((note) => LIMIT.test(note));
  const onPurpose = (job) => job.notes.some((note) => ON_PURPOSE.test(note));

  let seen = await read();
  if (!seen.some((job) => atLimit(job) || onPurpose(job))) {
    // The notes can land just after the run ends: one more look before saying GitHub gave no reason.
    await wait();
    seen = await read();
  }

  const cut = seen.filter(atLimit);
  if (cut.length) {
    const parts = cut.map((job) => {
      const limit = job.notes.map((note) => LIMIT.exec(note)?.[1]).find(Boolean);
      return limit ? `${job.name} (${limit})` : job.name;
    });
    return `${run.name}: stopped at its time limit: ${parts.join(', ')}. ${run.html_url}`;
  }
  if (seen.some(onPurpose)) return '';
  return `${run.name}: stopped before it finished, and GitHub gives no reason: ${seen.map((job) => job.name).join(', ')}. ${run.html_url}`;
}
