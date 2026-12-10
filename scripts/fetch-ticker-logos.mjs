#!/usr/bin/env node
/**
 * One-time (re-runnable) logo fetch: for each ticker in src/lib/ticker-logos.ts, read the company
 * logo URL from Finnhub's profile2 endpoint, download it once, and self-host it as
 * public/logos/<TICKER>.<ext>. Writes src/lib/generated/ticker-logo-manifest.json
 * ({ TICKER: "/logos/TICKER.png" }) which ticker-logos.ts reads first, so the app stops calling
 * a third-party favicon service per render for any ticker listed there.
 *
 * Needs FINNHUB_API_KEY (free tier is enough; ~60 calls/min, the script paces itself).
 * Usage: FINNHUB_API_KEY=... node scripts/fetch-ticker-logos.mjs [--tickers=NVDA,AMD] [--force]
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const manifestPath = path.join(root, 'src/lib/generated/ticker-logo-manifest.json');
const outDir = path.join(root, 'public/logos');
const key = process.env.FINNHUB_API_KEY;
const force = process.argv.includes('--force');
const only = (process.argv.find((a) => a.startsWith('--tickers=')) ?? '').slice(10).split(',').filter(Boolean);

async function tickerList() {
  if (only.length) return only.map((t) => t.toUpperCase());
  const src = await readFile(path.join(root, 'src/lib/ticker-logos.ts'), 'utf8');
  const block = src.slice(src.indexOf('TICKER_DOMAINS'), src.indexOf('};', src.indexOf('TICKER_DOMAINS')));
  return [...block.matchAll(/\b([A-Z]{1,5}):\s*'[a-z0-9.-]+'/g)].map((m) => m[1]);
}

async function main() {
  if (!key) {
    console.error('FINNHUB_API_KEY is not set - nothing fetched.');
    process.exit(1);
  }
  await mkdir(outDir, { recursive: true });
  const manifest = existsSync(manifestPath) ? JSON.parse(await readFile(manifestPath, 'utf8')) : {};
  let fetched = 0;
  for (const symbol of await tickerList()) {
    if (manifest[symbol] && !force) continue;
    try {
      const prof = await (await fetch(`https://finnhub.io/api/v1/stock/profile2?symbol=${symbol}&token=${key}`)).json();
      if (!prof?.logo) {
        console.log(`${symbol}: no logo on the profile`);
        continue;
      }
      const img = await fetch(prof.logo);
      if (!img.ok) {
        console.log(`${symbol}: logo download ${img.status}`);
        continue;
      }
      const ext = path.extname(new URL(prof.logo).pathname).toLowerCase() === '.svg' ? 'svg' : 'png';
      await writeFile(path.join(outDir, `${symbol}.${ext}`), Buffer.from(await img.arrayBuffer()));
      manifest[symbol] = `/logos/${symbol}.${ext}`;
      fetched += 1;
      console.log(`${symbol}: saved`);
    } catch (e) {
      console.log(`${symbol}: ${e instanceof Error ? e.message : 'failed'}`);
    }
    await new Promise((r) => setTimeout(r, 1100)); // stay under the free-tier rate limit
  }
  const sorted = Object.fromEntries(Object.entries(manifest).sort(([a], [b]) => a.localeCompare(b)));
  await writeFile(manifestPath, JSON.stringify(sorted, null, 2) + '\n');
  console.log(`done: ${fetched} new, ${Object.keys(sorted).length} total`);
}

main();
