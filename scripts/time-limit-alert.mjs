#!/usr/bin/env node
/**
 * Write the owner's line for a scheduled run that was stopped (scripts/lib/time-limit-alert.mjs).
 * Run by .github/workflows/time-limit-alert.yml. Reads GitHub only; the workflow sends the message.
 *
 * Usage:  GITHUB_REPOSITORY=owner/repo GITHUB_TOKEN=... RUN_ID=123 node scripts/time-limit-alert.mjs
 */
import { appendFileSync } from 'node:fs';
import { timeLimitAlert } from './lib/time-limit-alert.mjs';

const { GITHUB_REPOSITORY: repo, GITHUB_TOKEN: token, RUN_ID: runId, GITHUB_OUTPUT: output } = process.env;
if (!repo || !token || !/^\d+$/.test(runId ?? '')) {
  console.error('[time-limit-alert] GITHUB_REPOSITORY, GITHUB_TOKEN and a numeric RUN_ID are needed.');
  process.exit(1);
}

async function get(path) {
  const res = await fetch(`https://api.github.com${path}`, {
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'User-Agent': 'lyra-time-limit-alert' },
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) throw new Error(`GitHub ${res.status} on ${path}`);
  return res.json();
}

const detail = await timeLimitAlert({ get, repo, runId, wait: () => new Promise((done) => setTimeout(done, 20_000)) });
console.log(detail || '[time-limit-alert] Stopped by hand or replaced by a newer run. Nothing to send.');
if (output) appendFileSync(output, `detail=${detail.replace(/\s+/g, ' ')}\n`);
