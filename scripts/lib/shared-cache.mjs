/**
 * What /api/health's `cache` line means for a release or a nightly check, in words safe for a public log: nothing the
 * site answered is ever repeated. Upstash is the shared cache both sites use (src/lib/cache.ts).
 */
const WARNINGS = {
  'upstash-unreachable-timed-out': "the shared cache can't be reached: it did not answer in time",
  'upstash-unreachable-refused': "the shared cache can't be reached: it refused the key",
  'upstash-unreachable-over-limit': "the shared cache can't be reached: it is over its limit",
  'upstash-unreachable-other': "the shared cache can't be reached: the reason is not one Lyra knows",
  'upstash-unreachable': "the shared cache can't be reached: this version does not say why",
  memory: 'the shared cache is not set up, so each copy of the app keeps its own',
};

/** Null when the shared cache works, or what to warn. */
export function cacheWarning(health) {
  const cache = health?.cache;
  if (cache === 'upstash') return null;
  return Object.hasOwn(WARNINGS, cache) ? WARNINGS[cache] : 'health did not say whether the shared cache works';
}

/** Asks once more before warning, so one slow answer is not reported as the cache being down. */
export async function checkSharedCache(health, askAgain, {
  waitMs = 10_000,
  sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
} = {}) {
  if (!cacheWarning(health)) return null;
  await sleep(waitMs);
  return cacheWarning(await askAgain().catch(() => null));
}
