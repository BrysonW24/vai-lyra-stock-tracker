#!/usr/bin/env node
/**
 * Write today's feedback digest (scripts/lib/feedback-digest.mjs). Run by .github/workflows/feedback-digest.yml.
 *
 * Usage:  GITHUB_REPOSITORY=owner/repo GITHUB_TOKEN=... node scripts/feedback-digest.mjs [--rehearsal]
 *         --rehearsal prints the comment and writes nothing.
 */
import { runDigest } from './lib/feedback-digest.mjs';

const { GITHUB_REPOSITORY: repo, GITHUB_TOKEN: token } = process.env;
if (!repo || !token) {
  console.error('[feedback-digest] GITHUB_REPOSITORY and GITHUB_TOKEN are needed.');
  process.exit(1);
}

async function rest(method, path, body) {
  const res = await fetch(`https://api.github.com${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'Content-Type': 'application/json', 'User-Agent': 'lyra-feedback-digest' },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) throw new Error(`GitHub ${res.status} on ${method} ${path}: ${(await res.text()).slice(0, 200)}`);
  return res.status === 204 ? null : res.json();
}

async function graphql(query, variables) {
  const { data, errors } = await rest('POST', '/graphql', { query, variables });
  if (errors?.length) throw new Error(`GitHub GraphQL: ${errors[0].message}`);
  return data;
}

const rehearsal = process.argv.includes('--rehearsal');
const { text, wrote } = await runDigest({ rest, graphql, repo, now: new Date(), rehearsal, warn: (line) => console.log(`::warning::${line}`) });
if (!text) console.log('[feedback-digest] Nothing was opened, changed or closed. Nothing written.');
else if (wrote) console.log(`[feedback-digest] Written on issue ${wrote}.`);
else console.log(`[feedback-digest] Rehearsal, nothing written:\n\n${text}`);
