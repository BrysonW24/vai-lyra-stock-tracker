import { describe, expect, it } from 'vitest';
import { countedName } from '@/lib/counted-buttons';
import { pagePattern } from '@/lib/page-pattern';
import { appRoutes } from '../../../tests/e2e/routes';

describe('the page an address belongs to', () => {
  it('knows every page in src/app', () => {
    const pages = appRoutes();
    expect(pages.length).toBeGreaterThan(80);
    const missing = pages.filter((page) => pagePattern(page.replace(/\[[^\]]+\]/g, 'QZXW')) !== page).sort();
    expect(
      missing,
      `Visits to a page that isn't listed are counted as '/other'. Add this to PAGES in src/lib/page-pattern.ts: ${missing.map((page) => `'${page}'`).join(', ')}`,
    ).toEqual([]);
  });

  it('keeps a written address and drops the end slash', () => {
    expect(['/', '/portfolio', '/portfolio/', '/economy/chart-pack', '/economy/cpi', '/supply-chain/how-to-read'].map(pagePattern)).toEqual([
      '/', '/portfolio', '/portfolio', '/economy/chart-pack', '/economy/[figure]', '/supply-chain/how-to-read',
    ]);
  });

  it('never gives back an address it does not know', () => {
    expect([null, undefined, '', '/tickers/QZXW/more/QZXW', '/QZXW', '/tickers'].map(pagePattern)).toEqual(Array(6).fill('/other'));
  });
});

it('gives a press only a name from the list', () => {
  expect([countedName('ask-open'), countedName('Ask-Open'), countedName('BUY QZXW'), countedName(null)]).toEqual(['ask-open', null, null, null]);
});
