#!/usr/bin/env node
/**
 * One-time (re-runnable) Finnhub logo fetch for the unsuffixed US hand-map in
 * src/lib/ticker-logos.ts. This does not cover ASX reference names: their .AX symbols must not be
 * sent to Finnhub profile2 or silently mapped to an unrelated US listing. An ASX logo source and
 * permission to self-host its images require a separate entitlement decision.
 * Read the company logo URL from Finnhub's profile2 endpoint, download it once, and self-host it as
 * public/logos/<TICKER>.<ext>. Writes src/lib/generated/ticker-logo-manifest.json
 * ({ TICKER: "/logos/TICKER.png" }) which ticker-logos.ts reads first, so the app stops calling
 * a third-party favicon service per render for any ticker listed there.
 *
 * Needs FINNHUB_API_KEY (free tier is enough; ~60 calls/min, the script paces itself).
 * Safety: the logo URL must be https on the provider's logo host, no redirects; the bytes must be a png, jpeg
 * or webp of at most 200 KB whose content-type and magic bytes agree (SVG is never saved); tickers are validated.
 * Usage: node scripts/fetch-ticker-logos.mjs --dry-run [--tickers=NVDA,BHP.AX]
 *        FINNHUB_API_KEY=... node scripts/fetch-ticker-logos.mjs [--tickers=NVDA,AMD] [--force]
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { allowedLogoUrl, judgeLogo, readLimited, validTicker, MAX_LOGO_BYTES } from './lib/logo-checks.mjs';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const manifestPath = path.join(root, 'src/lib/generated/ticker-logo-manifest.json');
const outDir = path.join(root, 'public/logos');
const key = process.env.FINNHUB_API_KEY;
const force = process.argv.includes('--force');
const dryRun = process.argv.includes('--dry-run');
const only = (process.argv.find((a) => a.startsWith('--tickers=')) ?? '').slice(10).split(',').filter(Boolean);

async function tickerList() {
  if (only.length) {
    const upper = only.map((t) => t.toUpperCase());
    const bad = upper.filter((t) => !validTicker(t));
    if (bad.length) {
      console.error(`Invalid --tickers: ${bad.join(', ')}`);
      process.exit(1);
    }
    return upper;
  }
  const src = await readFile(path.join(root, 'src/lib/ticker-logos.ts'), 'utf8');
  const block = src.slice(src.indexOf('TICKER_DOMAINS'), src.indexOf('};', src.indexOf('TICKER_DOMAINS')));
  return [...block.matchAll(/\b([A-Z]{1,5}):\s*'[a-z0-9.-]+'/g)].map((m) => m[1]);
}

async function main() {
  const requested = await tickerList();
  const eligible = requested.filter((symbol) => !/\.(AX|AU)$/.test(symbol));
  const unsupported = requested.filter((symbol) => /\.(AX|AU)$/.test(symbol));
  if (dryRun) {
    console.log(JSON.stringify({ source: 'finnhub-profile2', eligible, unsupported, networkCalls: 0, writes: 0 }));
    return;
  }
  if (unsupported.length) {
    console.error(`Finnhub profile2 is not the authorised source for exchange-suffixed names: ${unsupported.join(', ')}`);
    process.exit(1);
  }
  if (!key) {
    console.error('FINNHUB_API_KEY is not set - nothing fetched.');
    process.exit(1);
  }
  await mkdir(outDir, { recursive: true });
  const manifest = existsSync(manifestPath) ? JSON.parse(await readFile(manifestPath, 'utf8')) : {};
  let fetched = 0;
  for (const symbol of eligible) {
    if (manifest[symbol] && !force) continue;
    try {
      const profRes = await fetch(`https://finnhub.io/api/v1/stock/profile2?symbol=${encodeURIComponent(symbol)}`, { headers: { 'X-Finnhub-Token': key }, redirect: 'error' });
      const prof = await profRes.json();
      if (!prof?.logo) {
        console.log(`${symbol}: no logo on the profile`);
        continue;
      }
      const url = allowedLogoUrl(prof.logo);
      if (!url) {
        console.log(`${symbol}: logo address not on the provider's host, skipped`);
        continue;
      }
      const img = await fetch(url, { redirect: 'error' });
      if (!img.ok) {
        console.log(`${symbol}: logo download ${img.status}`);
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
      const ext = verdict.ext;
      await writeFile(path.join(outDir, `${symbol}.${ext}`), bytes);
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
