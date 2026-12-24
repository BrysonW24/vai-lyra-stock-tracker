import { readdirSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { countedName } from '@/lib/counted-buttons';
import { pagePattern } from '@/lib/page-pattern';

/** Every page folder that takes a name in its address, as Next.js reads it. */
const named = readdirSync(path.resolve('src/app'), { recursive: true })
  .map((file) => String(file).split(path.sep).filter((part) => !/^\(.*\)$/.test(part)).join('/'))
  .filter((file) => file.endsWith('/page.tsx') && file.includes('['))
  .map((file) => `/${file.slice(0, -'/page.tsx'.length)}`);

describe('the page an address belongs to', () => {
  it('knows every page that takes a name, so its views are counted together', () => {
    expect(named.length).toBeGreaterThan(8);
    expect(named.map((page) => pagePattern(page.replace(/\[[^\]]+\]/g, 'QZXW')))).toEqual(named);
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
