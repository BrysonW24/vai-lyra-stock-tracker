import { describe, expect, it } from 'vitest';
import { allTickerSymbols, tickerDomain } from '@/lib/ticker-logos';

// Row 625: /radar logged "Failed to load resource: 404" because the favicon service has no icon for these
// four bare domains (it answers 404 with a plain globe). Checked live on 11 Dec: each host below returns 200.
const FIXED: Record<string, string> = {
  SNPS: 'www.synopsys.com',
  ROP: 'www.ropertech.com',
  PANW: 'www.paloaltonetworks.com',
  QLYS: 'blog.qualys.com',
};
const KNOWN_404 = ['synopsys.com', 'ropertech.com', 'paloaltonetworks.com', 'qualys.com', 'www.qualys.com'];

describe('logo domains the favicon service answers 404 for (row 625)', () => {
  it('maps the four tickers to a host that has an icon', () => {
    for (const [symbol, host] of Object.entries(FIXED)) expect(tickerDomain(symbol)).toBe(host);
  });

  it('no ticker maps to a domain known to 404', () => {
    const used = allTickerSymbols().map((symbol) => tickerDomain(symbol));
    for (const bad of KNOWN_404) expect(used).not.toContain(bad);
  });
});
