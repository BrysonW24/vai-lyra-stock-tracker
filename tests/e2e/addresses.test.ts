import { describe, expect, it } from 'vitest';
import { addressesIn, sampleAddresses } from './addresses';
import { appRoutes, DYNAMIC } from './routes';

const ROUTES = ['/', '/radar', '/ipos/[symbol]', '/tickers/[symbol]/more'];

describe('the addresses a browser test opens', () => {
  it('are read from the test, with their values', () => {
    expect(addressesIn(`for (const route of ['/radar', '/ipos/SPCX', "/tickers/NVDA/more?open=chart"]) {}`, ROUTES)).toEqual(['/radar', '/ipos/SPCX', '/tickers/NVDA/more?open=chart']);
  });
  it('include one opened by hand that is no page at all', () => expect(addressesIn("await page.goto('/raadr')", ROUTES)).toEqual(['/raadr']));
  it('leave out other text, an address built from a variable and a page the test draws itself', () => {
    expect(addressesIn("fetch('/api/health'); page.goto(`/ipos/${symbol}`); page.route('**/plain/a', draw); page.goto('/plain/a')", ROUTES)).toEqual([]);
  });
  it('cover the sample of every dynamic page', () => {
    const found = sampleAddresses(appRoutes()).map((sample) => sample.address);
    expect(Object.values(DYNAMIC).filter((address) => !found.includes(address))).toEqual([]);
  });
});
