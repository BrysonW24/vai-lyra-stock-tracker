import { deflateRawSync } from 'node:zlib';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const store = new Map<string, unknown>();
vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({ unstable_cache: (fn: unknown) => fn }));
vi.mock('@/lib/cache', () => ({
  cacheGet: async (key: string) => store.get(key) ?? null,
  cacheSet: async (key: string, value: unknown) => { store.set(key, value); return true; },
}));

import { firstFileInZip, parseFrenchMonths, readUsMarketHistory } from '../us-market-history';

/** Made-up figures in the library's own layout. None of its data is kept in this repository. */
function file(months = 1204, change: (rows: string[]) => string[] = (rows) => rows): string {
  const rows = Array.from({ length: months }, (_, i) => {
    const n = 1926 * 12 + 6 + i;
    return `${Math.floor(n / 12)}${String((n % 12) + 1).padStart(2, '0')},   1.50,  -2.00,   3.00,   0.25`;
  });
  return ['A made-up note.', '', ',Mkt-RF,SMB,HML,RF', ...change(rows), '', ' Annual Factors: January-December ', ',Mkt-RF,SMB,HML,RF', '  1927,  29.00,  -3.00,  -3.00,   3.00', ''].join('\r\n');
}

function zip(text: string, method: 0 | 8 = 8): Buffer {
  const name = Buffer.from('made-up.csv');
  const packed = method === 8 ? deflateRawSync(Buffer.from(text, 'latin1')) : Buffer.from(text, 'latin1');
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(method, 8);
  local.writeUInt16LE(name.length, 26);
  const entry = Buffer.alloc(46);
  entry.writeUInt32LE(0x02014b50, 0);
  entry.writeUInt16LE(method, 10);
  entry.writeUInt32LE(packed.length, 20);
  entry.writeUInt16LE(name.length, 28);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt32LE(local.length + name.length + packed.length, 16);
  return Buffer.concat([local, name, packed, entry, name, end]);
}

describe('firstFileInZip', () => {
  it.each([0, 8] as const)('opens packing %i', (method) => {
    expect(firstFileInZip(zip('hello', method))).toBe('hello');
  });
  it('throws on a page that is not a zip', () => {
    expect(() => firstFileInZip(Buffer.from('<html>Not found</html>'))).toThrow('not a zip');
  });
});

describe('parseFrenchMonths', () => {
  it('adds the bills back to the market, and stops before the yearly table', () => {
    const { firstMonth, moves } = parseFrenchMonths(file());
    expect(firstMonth).toBe('1926-07');
    expect(moves).toHaveLength(1204);
    expect(new Set(moves)).toEqual(new Set([1.0175]));
  });
  it.each([
    ['a missing month', file(1204, (rows) => rows.filter((_, i) => i !== 600)), 'a month is missing'],
    ['an unknown month', file(1204, (rows) => rows.map((row, i) => (i === 9 ? row.replace('1.50', '-99.99') : row))), 'could not be real'],
    ['an empty figure', file(1204, (rows) => rows.map((row, i) => (i === 9 ? row.replace('0.25', '') : row))), 'a figure is missing'],
    ['a figure that is a word', file(1204, (rows) => rows.map((row, i) => (i === 9 ? row.replace('1.50', 'n/a') : row))), 'could not be real'],
    ['a cut-off file', file(900), 'cut off'],
    ['new columns', file().replaceAll('RF\r\n', 'RF,MOM\r\n'), 'columns have changed'],
  ])('refuses %s', (_, text, why) => {
    expect(() => parseFrenchMonths(text)).toThrow(why);
  });
});

describe('readUsMarketHistory', () => {
  beforeEach(() => store.clear());

  it('reads the file', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(new Uint8Array(zip(file())))));
    expect((await readUsMarketHistory())?.moves).toHaveLength(1204);
  });
  it('gives null on a failed read, and leaves the library alone for a while', async () => {
    const fetched = vi.fn(async () => new Response('busy', { status: 503 }));
    vi.stubGlobal('fetch', fetched);
    expect(await readUsMarketHistory()).toBeNull();
    expect(await readUsMarketHistory()).toBeNull();
    expect(fetched).toHaveBeenCalledTimes(1);
  });
});
