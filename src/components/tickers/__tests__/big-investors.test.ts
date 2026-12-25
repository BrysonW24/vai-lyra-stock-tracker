import { describe, expect, it } from 'vitest';
import { investorFromFiling, type FilingRow } from '@/lib/investor-filings';
import type { Investor } from '@/lib/world-radar';
import { bigInvestorRows, sharesText } from '../big-investors';

const NOW = new Date('2026-12-25T04:00:00Z');
const roster = (id: string, firm: string): Investor => ({ id, name: firm, firm, strategy: '', themes: [], filingType: '', filingDate: '', periodEnd: '', moves: [] });
type Line = NonNullable<FilingRow['positions']>[number];
const line = (action: string, shares: number, before: number | null, more: Partial<Line> = {}): Line => ({ cusip: '1', symbol: 'NWR', name: 'Northwind', weight_pct: 2, action, shares, prev_shares: before, ...more });
const filing = (position: Line, more: Partial<FilingRow> = {}): FilingRow => ({
  manager_id: 'a', period_end: '2026-09-30', filing_date: '2026-11-13', form: '13F-HR', cik: '123', accession: '0000000123-26-000004', positions: [position], options: [], ...more,
});
/** From the stored row to the words, as the page reads it. */
const rows = (position: Line, more: Partial<FilingRow> = {}, after: Partial<Investor> = {}, firm = 'Harbourline Capital LP') =>
  bigInvestorRows([{ ...investorFromFiling(roster('a', firm), filing(position, more)), ...after }], 'NWR', NOW);

describe('what a big investor did', () => {
  it('says how many shares it added, for which quarter, and opens the filing', () => {
    expect(rows(line('increase', 2_561_223, 1_381_247))).toEqual([{
      id: 'a', title: 'Harbourline Capital added', meta: 'Big investor · quarter to 30 Sep', value: '1.2m shares',
      href: 'https://www.sec.gov/Archives/edgar/data/123/000000012326000004/0000000123-26-000004-index.htm',
    }]);
  });

  it.each([
    ['holds fewer shares', line('reduce', 5_090_148, 6_471_615), 'quarter to', '1.4m fewer'],
    ['bought in', line('new', 8_032_477, 0), 'quarter to', '8.0m shares'],
    ['held', line('hold', 42_573_061, 41_888_806), 'on', '42.6m shares'],
    ['held', line('unknown', 5_000, null), 'on', '5,000 shares'],
  ])('says it %s', (words, position, when, value) => {
    expect(rows(position)[0]).toMatchObject({ title: `Harbourline Capital ${words}`, meta: `Big investor · ${when} 30 Sep`, value });
  });

  it.each([['doubled', line('increase', 2_000_000, 1_000_000)], ['halved', line('reduce', 500_000, 1_000_000)]])('only says it held when the count %s, since a share split does that too', (_name, position) => {
    expect(rows(position)[0]).toMatchObject({ title: 'Harbourline Capital held', meta: 'Big investor · on 30 Sep' });
  });

  it.each(['exit', 'options_only'])('only says it held when the same filing also lists its old shares as gone (%s), since a new share number does that', (gone) => {
    const positions = [line('new', 100_000, 0, { cusip: '2' }), line(gone, 0, 1_000_000)];
    expect(rows(positions[0]!, { positions })[0]).toMatchObject({ title: 'Harbourline Capital held', meta: 'Big investor · on 30 Sep', value: '100k shares' });
    expect(rows(positions[0]!, { positions: [...positions].reverse() })).toHaveLength(1);
  });

  it('only says it held when the filing before is more than a quarter older', () => {
    expect(rows(line('increase', 1_200, 1_000), {}, { comparedWithPeriod: '2025-12-31' })[0]).toMatchObject({ title: 'Harbourline Capital held', value: '1,200 shares' });
  });
});

describe('who gets no row', () => {
  it.each([
    ['has sold out', line('exit', 0, 900_000), {}, {}],
    ['only has options', line('options_only', 0, 900_000), {}, {}],
    ['holds a bond of the company', line('new', 900_000, 0, { share_class: 'a bond or note' }), {}, {}],
    ['holds another company', line('new', 900_000, 0, { symbol: 'EXA' }), {}, {}],
    ['last filed a year ago', line('hold', 900_000, 900_000), { period_end: '2025-09-30' }, {}],
    ['is only on the hand-typed list', line('hold', 900_000, 900_000), {}, { source: 'hand-typed' as const }],
  ])('an investor that %s', (_name, position, more, after) => {
    expect(rows(position, more, after)).toEqual([]);
  });
});

it('puts those that changed their holding first, then the larger number of shares', () => {
  const investor = (id: string, position: Line) => investorFromFiling(roster(id, id), filing(position));
  const list = [investor('Big', line('hold', 9_000_000, 9_000_000)), investor('Small', line('increase', 1_100, 1_000)), investor('Mid', line('reduce', 8_000, 9_000))];
  expect(bigInvestorRows(list, 'NWR', NOW).map((row) => row.title)).toEqual(['Mid holds fewer shares', 'Small added', 'Big held']);
});

it('writes a firm without its legal ending, and a count as a reader would', () => {
  expect(['Renaissance Technologies LLC', 'Baillie Gifford & Co', 'Berkshire Hathaway'].map((firm) => rows(line('hold', 5, 5), {}, {}, firm)[0]!.title)).toEqual(['Renaissance Technologies held', 'Baillie Gifford held', 'Berkshire Hathaway held']);
  expect([1, 4_980, 231_000, 999_600, 1_234_567, 227_917_808].map(sharesText)).toEqual(['1 share', '4,980 shares', '231k shares', '1.0m shares', '1.2m shares', '228m shares']);
});
