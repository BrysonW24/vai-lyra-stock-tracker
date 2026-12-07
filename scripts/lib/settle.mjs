/**
 * Ask again until the answer is right, for a bounded time.
 *
 * A domain that has just been re-pointed keeps serving the previous build for a little while (and
 * can refuse or stall while the new one cold-starts), so one early look reports a good deploy as
 * wrong. `check` returns the list of problems; an empty list ends the wait. What is still wrong
 * when the time runs out is returned, so a deploy that never comes right still fails.
 */
export async function settle(check, {
  timeoutMs = 90_000,
  intervalMs = 6_000,
  now = Date.now,
  sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  onRetry = () => {},
} = {}) {
  const deadline = now() + timeoutMs;
  for (;;) {
    let problems;
    try {
      problems = await check();
    } catch (error) {
      problems = [`did not answer: ${String(error?.cause?.message ?? error?.message ?? error)}`];
    }
    if (!problems.length || now() + intervalMs > deadline) return problems;
    onRetry(problems);
    await sleep(intervalMs);
  }
}
