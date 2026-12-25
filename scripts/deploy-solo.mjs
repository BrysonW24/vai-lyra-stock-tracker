#!/usr/bin/env node
/**
 * Deploy Lyra Solo - the no-account, bring-your-own-key site.
 *
 * Solo is not a fork: it is this same code built with NO Supabase environment in scope, which is
 * what the Vercel Preview environment of this project provides. So "deploy Solo" is: build a
 * preview deployment of the current tree, point the Solo domain at it, and PROVE it came up in
 * Solo mode at the version just released.
 *
 * Why a script: the Vercel project is deliberately not connected to git (deploys are manual), so
 * pushing the `solo` branch deploys nothing. Until this existed there was no Solo step in the
 * release ritual at all, and Solo sat a full release behind production for a month without
 * anything noticing. Run this after every production deploy:
 *
 *   npx vercel --prod --yes && npm run deploy:solo
 *
 * The proof matters as much as the deploy. If the Preview environment ever gains Supabase
 * variables, this build would silently become an accounted site on the Solo domain - so the script
 * fails unless /api/health reports the demo/no-database mode and /api/trades answers as Solo does.
 * It warns, without failing, when health's shared cache line is not "upstash".
 */
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { settle } from './lib/settle.mjs';
import { checkSharedCache } from './lib/shared-cache.mjs';

const DOMAIN = process.env.SOLO_DOMAIN || 'solo.lyra.vivacityai.com.au';
const expected = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;

/** Run the Vercel CLI, show its output, and hand back everything it printed (both streams). */
function vercel(args) {
  const result = spawnSync('npx', ['vercel', ...args], { encoding: 'utf8' });
  const output = `${result.stdout ?? ''}\n${result.stderr ?? ''}`;
  process.stdout.write(output.trim() ? `${output.trim()}\n` : '');
  if (result.status !== 0) {
    console.error(`[deploy-solo] FAIL - \`vercel ${args.join(' ')}\` exited ${result.status}.`);
    process.exit(1);
  }
  return output;
}

// `--url <deployment>` points the Solo domain at a preview that is already built (a retry, or a
// preview you want to promote) instead of building a new one.
const urlFlag = process.argv.indexOf('--url');
let url = urlFlag > -1 ? process.argv[urlFlag + 1] : null;

if (!url) {
  console.log(`[deploy-solo] building a preview deployment of v${expected} ...`);
  // NEXT_PUBLIC_* is inlined at build time, so the flag has to be a build variable too.
  // The "create an account" prompt points at the accounted site. Accounts are parked while Lyra
  // runs without its database (issue #3), so it is OFF unless SOLO_UPGRADE_CTA=1 asks for it -
  // an invitation to sign up somewhere nobody can sign in is worse than no invitation.
  const cta = process.env.SOLO_UPGRADE_CTA === '1' ? '1' : '';
  const output = vercel([
    'deploy', '--yes',
    '--build-env', `NEXT_PUBLIC_SOLO_UPGRADE_CTA=${cta}`,
    '--env', `NEXT_PUBLIC_SOLO_UPGRADE_CTA=${cta}`,
  ]);
  // The CLI reports the deployment differently by mode (a bare URL, a "Preview https://..." line,
  // or JSON with no scheme), so match the hostname itself and take the last one it printed.
  const hosts = output.match(/[a-z0-9][a-z0-9-]*\.vercel\.app/g) ?? [];
  url = hosts.length ? `https://${hosts[hosts.length - 1]}` : null;
}
if (!url) {
  console.error('[deploy-solo] FAIL - could not read the deployment URL from the Vercel CLI output.');
  process.exit(1);
}
if (!url.startsWith('https://')) url = `https://${url}`;
console.log(`[deploy-solo] pointing ${DOMAIN} at ${url} ...`);
vercel(['alias', 'set', url, DOMAIN]);

// The domain keeps serving the previous build for a short while after the alias moves, so keep
// asking for up to 90 seconds before calling it wrong.
const getJson = async (path) => {
  const response = await fetch(`https://${DOMAIN}${path}`, { cache: 'no-store', signal: AbortSignal.timeout(30_000) });
  return response.json();
};

let served = null;
const problems = await settle(async () => {
  const health = await getJson('/api/health');
  const trades = await getJson('/api/trades');
  served = health;
  const found = [];
  if (health.version !== expected) found.push(`version is ${health.version}, expected ${expected}`);
  if (health.mode !== 'demo') found.push(`mode is "${health.mode}" - the Preview environment has database variables in scope, so this is NOT Solo`);
  if (!(trades.ok === true && trades.demo === true)) found.push('/api/trades did not answer as Solo does ({ok:true, demo:true})');
  return found;
}, { onRetry: (found) => console.log(`[deploy-solo] not settled yet (${found[0]}) - asking again ...`) });

if (problems.length) {
  console.error(`[deploy-solo] FAIL - ${DOMAIN} is still wrong after 90 seconds:`);
  for (const problem of problems) console.error(`  - ${problem}`);
  process.exit(1);
}
console.log(`[deploy-solo] ok - ${DOMAIN} serves v${served.version} in Solo mode.`);
const down = await checkSharedCache(served, () => getJson('/api/health'));
if (down) console.warn(`[deploy-solo] WARNING - ${down}.`);
else console.log('[deploy-solo] ok - shared cache: upstash');
