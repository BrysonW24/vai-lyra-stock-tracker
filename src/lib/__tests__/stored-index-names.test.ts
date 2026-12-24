import { describe, expect, it } from 'vitest';
import contract from '../../../contracts/market-events.json';
import { regionWords, subjectParts, subjectWords } from '@/lib/stored-subject';
import { STORED_TABLES, storedDataSub, storedIndexNames, type StoredTableData } from '@/lib/stored-tables';

describe('an index stored under its price-feed code', () => {
  const names = storedIndexNames();

  it('has a name and a market for every index the market-events job can write', () => {
    expect(contract.indexes.length).toBeGreaterThan(0);
    for (const index of contract.indexes) {
      const part = subjectParts(index.symbol, index.region, names);
      expect(part.name, index.symbol).not.toMatch(/\^/);
      expect(part.name.length, index.symbol).toBeGreaterThan(1);
      expect(part.kind).toBe('Index');
      expect(part.region.length, index.symbol).toBeGreaterThan(1);
    }
  });

  it('reads Taiwan\'s index as the board names it, in its own market', () => {
    expect(subjectParts('^TWII', 'asia', names)).toEqual({ name: 'Taiex', kind: 'Index', region: 'Taiwan' });
    expect(subjectParts('^GSPC', 'us', names)).toEqual({ name: 'S&P 500', kind: 'Index', region: 'United States' });
  });

  it('keeps the code of an index nobody listed, and still calls it an index in its session', () => {
    expect(subjectParts('^NOTLISTED', 'asia', names)).toEqual({ name: '^NOTLISTED', kind: 'Index', region: 'Asia' });
    expect(subjectParts('^NOTLISTED', 'europe')).toEqual({ name: '^NOTLISTED', kind: 'Index', region: 'Europe' });
  });

  it('does not take a subject spelled like something every object has for an index, a kind or a region', () => {
    for (const word of ['constructor', 'toString', 'hasOwnProperty', '__proto__']) {
      expect(subjectParts(word, 'us', names), word).toEqual({ name: word, kind: '', region: 'United States' });
      expect(subjectParts(`${word}:semiconductors:us`, 'us', names).kind, word).toBe('');
      expect(subjectWords(`${word}:semiconductors:us`), word).toBe(`${word}:semiconductors:us`);
      expect(regionWords(word), word).toBe(word.toUpperCase());
    }
  });

  it('leaves a company and a theme as they were', () => {
    expect(subjectParts('MSFT', 'us', names)).toEqual({ name: 'MSFT', kind: '', region: 'United States' });
    expect(subjectParts('theme:semiconductors:us', 'us', names)).toEqual({ name: 'Semiconductors', kind: 'Theme', region: 'United States' });
  });
});

describe('the line under Stored data', () => {
  const tables = (unavailable: boolean): StoredTableData[] => STORED_TABLES.map((spec) => ({ spec, rows: [], readAt: null, unavailable }));

  it('says the page could not load only when there is a database and no table was read', () => {
    expect(storedDataSub(tables(true), true)).toBe('Could not load');
    expect(storedDataSub(tables(false), true)).toBe('What Lyra keeps, and how fresh');
    const oneDown = tables(false);
    oneDown[0] = { ...oneDown[0]!, unavailable: true };
    expect(storedDataSub(oneDown, true)).toBe('What Lyra keeps, and how fresh');
  });

  it('does not call Solo, which has no database, a failed load', () => {
    expect(storedDataSub(tables(true), false)).toBe('What Lyra keeps, and how fresh');
  });
});
