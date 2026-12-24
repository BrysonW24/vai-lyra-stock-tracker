import { gzipSync } from 'node:zlib';
import { test } from './support';

/** TEMPORARY, for this draft alone: prints the scripts each page asks for first, squeezed as the build log counts them. */
const PAGES = '/ /account /account/appearance /account/data /account/notifications /ai-ops /auth/login /briefing /calculators /calendar /charts /commodities /comparison /economy /education /education/glossary /emerging-winners /feedback /filings /findings /flows /fundamentals /graph /holdings /intelligence /investors /ipos /models /onboarding /paper /paper-bot /plan /portfolio /privacy /radar /saved /settings /simulation /small-caps /smart-money /tickers/NVDA /story /strategy-lab /supply-chain /support /telegram /terms /themes /themes/power-grid /track-record /trades /transparency /twin /updates /updates/read /visual-library /watchlist /welcome /whats-new /wire'.split(' ');

test('script sizes', async ({ request }) => {
  test.setTimeout(240_000);
  const sizes = new Map<string, number>();
  for (const path of PAGES) {
    const page = await request.get(path, { headers: { cookie: 'lyra_onboarded=1' } });
    const html = await page.text();
    const scripts = [...new Set([...html.matchAll(/<script\b[^>]*>/g)].filter(([tag]) => !/nomodule/i.test(tag!)).flatMap(([tag]) => /\bsrc="(\/_next\/[^"]+)"/.exec(tag!)?.[1]?.replaceAll('&amp;', '&') ?? []))];
    let total = 0;
    for (const src of scripts) {
      if (!sizes.has(src)) sizes.set(src, gzipSync(await (await request.get(src)).body()).byteLength);
      total += sizes.get(src)!;
    }
    console.log(`SIZE ${path} ${page.status()} ${new URL(page.url()).pathname} ${scripts.length} ${total}`);
  }
});
