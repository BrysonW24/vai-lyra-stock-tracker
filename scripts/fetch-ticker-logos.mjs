#!/usr/bin/env node
/**
 * Fetches each company logo ONCE from Logo.dev and stores it as one of Lyra's own files, so the
 * app never asks another site for a logo: that request would name a stock the reader may hold.
 *
 * Logo.dev is the source the founder chose on 24 Dec 2026 ("yes to logos and logo.dev"): its docs
 * say every plan may store the images its API returns and serve them itself. The names are a fixed
 * public list (the hand-map in src/lib/ticker-logos.ts, or --tickers), never anyone's holdings.
 *
 * For each name: ask https://api.logo.dev/v2/brands/logo?ticker=..., download the signed file it
 * answers with, and save it as public/logos/<TICKER>.webp. It writes
 *   src/lib/generated/ticker-logo-manifest.json   { TICKER: "/logos/TICKER.webp" }   what the app reads
 *   src/lib/generated/ticker-logo-sources.json    { TICKER: { source, etag, fetched } }   where each file came from
 * A file stored before Logo.dev has no entry in the second list; a run replaces it when Logo.dev
 * has the logo. This script never deletes a file: it lists the ones it left unused.
 *
 * Needs LOGO_DEV_SECRET_KEY (the key that starts sk_), set as a repository secret and read here
 * only. It is never sent anywhere but api.logo.dev, never printed, and never reaches the app.
 * Cost: a found logo is 2 credits; a run looks up at most 200 names, inside the free month.
 * Safety: the file's address must be https on Logo.dev's picture host, no redirects; the bytes
 * must be a png, jpeg or webp of at most 200 KB whose content-type and magic bytes agree (SVG is
 * never saved); tickers are validated before they name a file.
 *
 * Usage: node scripts/fetch-ticker-logos.mjs --dry-run [--tickers=NVDA,BHP.AX]
 *        LOGO_DEV_SECRET_KEY=... node scripts/fetch-ticker-logos.mjs [--tickers=NVDA,BHP.AX] [--refresh] [--limit=50]
 *        (LOGO_TICKERS=NVDA,BHP.AX does the same as --tickers, for the workflow.)
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { judgeLogo, readLimited, validTicker, MAX_LOGO_BYTES } from './lib/logo-checks.mjs';
import { DEFAULT_LIMIT, SOURCE, downloadUrl, fromAnEarlierSource, lookupUrl, planRun, readLookup, validSecretKey } from './lib/logo-dev.mjs';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const manifestPath = path.join(root, 'src/lib/generated/ticker-logo-manifest.json');
const sourcesPath = path.join(root, 'src/lib/generated/ticker-logo-sources.json');
const outDir = path.join(root, 'public/logos');
const key = process.env.LOGO_DEV_SECRET_KEY;
const refresh = process.argv.includes('--refresh');
const dryRun = process.argv.includes('--dry-run');
const flag = (name) => (process.argv.find((a) => a.startsWith(`--${name}=`)) ?? '').slice(name.length + 3);
const only = (flag('tickers') || process.env.LOGO_TICKERS || '').split(',').map((t) => t.trim()).filter(Boolean);
const limit = Math.min(Math.max(Number.parseInt(flag('limit'), 10) || DEFAULT_LIMIT, 1), DEFAULT_LIMIT);

const readJson = async (file) => (existsSync(file) ? JSON.parse(await readFile(file, 'utf8')) : {});
const sorted = (o) => Object.fromEntries(Object.entries(o).sort(([a], [b]) => a.localeCompare(b)));
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

async function tickerList() {
  if (only.length) {
    const upper = only.map((t) => t.toUpperCase());
    const bad = upper.filter((t) => !validTicker(t));
    if (bad.length) {
      console.error(`Invalid tickers: ${bad.join(', ')}`);
      process.exit(1);
    }
    return upper;
  }
  const src = await readFile(path.join(root, 'src/lib/ticker-logos.ts'), 'utf8');
  const block = src.slice(src.indexOf('TICKER_DOMAINS'), src.indexOf('};', src.indexOf('TICKER_DOMAINS')));
  return [...block.matchAll(/\b([A-Z]{1,5}):\s*'[a-z0-9.-]+'/g)].map((m) => m[1]);
}

/** One lookup, asking once more after a "too many requests". The key goes to api.logo.dev only. */
async function lookup(symbol) {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const res = await fetch(lookupUrl(symbol), { headers: { Authorization: `Bearer ${key}` }, redirect: 'error' });
    const body = await res.json().catch(() => null);
    const answer = readLookup(res.status, body, res.headers);
    if (answer.kind !== 'wait') return answer;
    if (attempt === 0) await pause(answer.seconds * 1000);
  }
  return { kind: 'stop', why: 'Logo.dev is still asking the job to slow down' };
}

async function main() {
  const wanted = await tickerList();
  const manifest = await readJson(manifestPath);
  const sources = await readJson(sourcesPath);
  const plan = planRun({ wanted, sources, limit, refresh });
  if (dryRun) {
    console.log(JSON.stringify({ source: SOURCE, lookups: plan.lookups, next: plan.next, held: plan.held, replaces: plan.lookups.filter((t) => manifest[t]), networkCalls: 0, writes: 0 }));
    return;
  }
  if (!validSecretKey(key)) {
    console.error('LOGO_DEV_SECRET_KEY is not set, or is not a Logo.dev secret key (it starts sk_) - nothing fetched.');
    process.exit(1);
  }
  await mkdir(outDir, { recursive: true });
  const unused = [];
  let saved = 0;
  let stopped = null;
  for (const symbol of plan.lookups) {
    try {
      const answer = await lookup(symbol);
      if (answer.kind === 'stop') {
        stopped = answer.why;
        break;
      }
      if (answer.kind !== 'ready') {
        console.log(`${symbol}: ${answer.why}`);
        continue;
      }
      if (sources[symbol]?.source === SOURCE && sources[symbol].etag === answer.etag) {
        console.log(`${symbol}: unchanged`);
        continue;
      }
      const url = downloadUrl(answer.url);
      if (!url) {
        console.log(`${symbol}: the file's address is not on Logo.dev's picture host, skipped`);
        continue;
      }
      const img = await fetch(url, { redirect: 'error' }); // no key: the address is signed
      if (!img.ok) {
        console.log(`${symbol}: download ${img.status}`);
        continue;
      }
      const bytes = await readLimited(img, MAX_LOGO_BYTES);
      if (!bytes) {
        console.log(`${symbol}: skipped, larger than ${MAX_LOGO_BYTES} bytes`);
        continue;
      }
      const verdict = judgeLogo(img.headers.get('content-type'), bytes);
      if (!verdict.ok) {
        console.log(`${symbol}: skipped, ${verdict.why}`);
        continue;
      }
      const file = `/logos/${symbol}.${verdict.ext}`;
      await writeFile(path.join(root, 'public', file), bytes);
      if (manifest[symbol] && manifest[symbol] !== file) unused.push(manifest[symbol]);
      manifest[symbol] = file;
      sources[symbol] = { source: SOURCE, etag: answer.etag, fetched: new Date().toISOString().slice(0, 10) };
      saved += 1;
      console.log(`${symbol}: saved`);
    } catch (e) {
      console.log(`${symbol}: ${e instanceof Error ? e.message : 'failed'}`);
    }
    await pause(700); // under Logo.dev's 100 lookups a minute
  }
  await writeFile(manifestPath, JSON.stringify(sorted(manifest), null, 2) + '\n');
  await writeFile(sourcesPath, JSON.stringify(sorted(sources), null, 2) + '\n');
  const earlier = fromAnEarlierSource(manifest, sources);
  console.log(`done: ${saved} saved, ${Object.keys(manifest).length} logos listed`);
  if (plan.next.length) console.log(`for the next run (past this run's ${limit}): ${plan.next.join(', ')}`);
  if (earlier.length) console.log(`still from an earlier source, not Logo.dev: ${earlier.join(', ')}`);
  if (unused.length) console.log(`replaced and no longer used (not deleted): ${unused.join(', ')}`);
  if (stopped) {
    console.error(`stopped early: ${stopped}`);
    process.exit(1);
  }
}

main();
