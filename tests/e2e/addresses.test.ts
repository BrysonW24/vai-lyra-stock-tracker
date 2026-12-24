import { describe, expect, it } from 'vitest';
import { addressesIn, opensPages } from './addresses-in';

const ROUTES = ['/', '/radar', '/ipos/[symbol]', '/tickers/[symbol]/more'];

describe('the addresses a browser test opens', () => {
  it('are read from the test, with their values', () => {
    expect(addressesIn(`for (const route of ['/radar', '/ipos/SPCX', "/tickers/NVDA/more?open=chart"]) {}`, ROUTES)).toEqual(['/radar', '/ipos/SPCX', '/tickers/NVDA/more?open=chart']);
  });
  it('include one opened by hand that is no page at all', () => expect(addressesIn("await page.goto('/raadr')", ROUTES)).toEqual(['/raadr']));
  it('leave out other text, an address built from a variable and a page the test draws itself', () => {
    expect(addressesIn("fetch('/api/health'); page.goto(`/ipos/${symbol}`); page.route('**/plain/a', draw); page.goto('/plain/a')", ROUTES)).toEqual([]);
  });
  it('leave out a page with its blank unfilled, which is a key and not an address', () => {
    expect(addressesIn("const DYNAMIC = { '/ipos/[symbol]': '/ipos/MRDC9' }", ROUTES)).toEqual(['/ipos/MRDC9']);
  });
  it('are read from the browser tests and what they share, never from a unit test beside them', () => {
    expect(['pages.e2e.ts', 'routes.ts', 'pictures.shots.ts', 'addresses.test.ts', 'README.md'].filter(opensPages)).toEqual(['pages.e2e.ts', 'routes.ts', 'pictures.shots.ts']);
  });
});
