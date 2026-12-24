/** One plain sector per stock, from the checked-in list. */
import { describe, expect, it } from 'vitest';
import list from '@/lib/market/sectors.json';
import { SECTOR_CREDIT, SECTOR_NAMES, sectorOf } from '@/lib/market/sectors';
import { SCANNED_NAMES } from '@/lib/sec/names';

describe('the sector of a stock', () => {
  it.each([
    ['NVDA', 'Technology', 'wikipedia'],
    ['META', 'Communication', 'wikipedia'],
    ['CBA.AX', 'Financials', 'wikipedia'],
    ['BHP.AX', 'Materials', 'wikipedia'],
    ['TSM', 'Technology', 'sec'],
    ['SPOT', 'Communication', 'sec'],
    ['ENTG', 'Technology', 'hand'],
  ])('%s is in %s', (symbol, name, from) => {
    expect(sectorOf(symbol)).toMatchObject({ name, from });
  });

  it('reads a share class with a dot or a dash, in any case', () => {
    expect(sectorOf('BRK.B')?.id).toBe('financials');
    expect(sectorOf(' brk-b ')).toEqual(sectorOf('BRK.B'));
  });

  it('gives nothing for a name in no source, and never takes one exchange for the other', () => {
    expect(sectorOf('NOTREAL')).toBeNull();
    expect(sectorOf('')).toBeNull();
    expect(sectorOf('constructor')).toBeNull();
    // CBA.AX is a bank in Sydney. A US ticker spelled the same would be another company.
    expect(sectorOf('CBA')).toBeNull();
    expect(sectorOf('NVDA.AX')).toBeNull();
  });

  it('has one for every name Lyra scans', () => {
    expect(SCANNED_NAMES.map(([symbol]) => symbol).filter((symbol) => !sectorOf(symbol))).toEqual([]);
  });
});

describe('the list itself', () => {
  const groups = [...Object.entries(list.wikipedia.us.sectors), ...Object.entries(list.wikipedia.asx.sectors)];

  it('uses only the eleven sectors, and every one is used in both countries', () => {
    const known = Object.keys(SECTOR_NAMES).sort();
    expect(Object.keys(list.wikipedia.us.sectors).sort()).toEqual(known);
    expect(Object.keys(list.wikipedia.asx.sectors).sort()).toEqual(known);
    for (const id of [...Object.values(list.sec.codes), ...Object.values(list.byHand).map((row) => row.sector)]) expect(known).toContain(id);
  });

  it('lists each index about whole, with no company in two sectors', () => {
    for (const { sectors, least, most } of [
      { sectors: list.wikipedia.us.sectors, least: 480, most: 520 },
      { sectors: list.wikipedia.asx.sectors, least: 180, most: 210 },
    ]) {
      const symbols = Object.values(sectors).flatMap((row) => row.split(' '));
      expect(new Set(symbols).size).toBe(symbols.length);
      expect(symbols.length).toBeGreaterThanOrEqual(least);
      expect(symbols.length).toBeLessThanOrEqual(most);
    }
    expect(groups.flatMap(([, row]) => row.split(' ')).filter((symbol) => !/^[A-Z0-9-]{1,7}$/.test(symbol))).toEqual([]);
  });

  it('knows every SEC code it leans on, and gives a reason for each sector set by hand', () => {
    expect(Object.values(list.sec.companies).filter((code) => !Object.hasOwn(list.sec.codes, code))).toEqual([]);
    expect(Object.values(list.byHand).filter((row) => !row.why.trim())).toEqual([]);
  });

  it('credits Wikipedia, its licence and the two pages', () => {
    expect(SECTOR_CREDIT.words).toContain('Wikipedia (CC BY-SA 4.0)');
    expect(SECTOR_CREDIT.pages).toEqual(['https://en.wikipedia.org/wiki/List_of_S%26P_500_companies', 'https://en.wikipedia.org/wiki/S%26P%2FASX_200']);
  });
});
