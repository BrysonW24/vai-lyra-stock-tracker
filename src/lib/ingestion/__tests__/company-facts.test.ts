import { describe, expect, it } from 'vitest';
import { FACT_DAYS, INSIDER_DAYS, readCompanyFacts, type FactsDb } from '../company-facts';

const NOW = new Date('2026-12-24T08:00:00Z');
const daysAgo = (days: number) => new Date(NOW.getTime() - days * 86_400_000).toISOString();
type Row = Record<string, unknown>;

/** A made-up database that applies the filters it is given, so a read that forgets one gets the wrong rows. */
function database(tables: Record<string, Row[] | 'broken'>): FactsDb {
  const field = (row: Row, column: string) => {
    const [name, key] = column.split('->>');
    return key ? (row[name] as Row | null)?.[key] : row[name];
  };
  return {
    from(table: string) {
      let kept = tables[table] ?? [];
      const query = {
        select: () => query,
        eq: (column: string, value: unknown) => ((kept = kept === 'broken' ? kept : kept.filter((row) => field(row, column) === value)), query),
        in: (column: string, values: string[]) => ((kept = kept === 'broken' ? kept : kept.filter((row) => values.includes(String(field(row, column))))), query),
        limit: (count: number) => ((kept = kept === 'broken' ? kept : kept.slice(0, count)), query),
        then: (done: (result: { data: unknown; error: unknown }) => unknown) =>
          Promise.resolve(kept === 'broken' ? { data: null, error: { message: 'down' } } : { data: kept, error: null }).then(done),
      };
      return query;
    },
  };
}

const REPORT = 'https://www.sec.gov/Archives/edgar/data/7/000000000726000001/report.htm';
const FORM4 = 'https://www.sec.gov/Archives/edgar/data/7/000000000726000050/dec.xml';
const fact = (name: string, value: unknown, more: Row = {}): Row => ({
  symbol: 'NWR', fact: name, value, source_url: REPORT, as_of: '2026-02-20', read_at: daysAgo(2), ...more,
});
const CHIEF = {
  name: 'Lisa Su', as_filed: 'Su Lisa T', wikidata: 'Q2', since: '2014-10-08', wikipedia: 'Lisa_Su', linkedin: 'lisasu',
  photo: { file: 'Lisa Su & co.jpg', licence: 'CC BY-SA 3.0 de', credit: 'Jo Bloggs' },
};
const STRIP = {
  from: '2026-01', to: '2026-12',
  months: { '2026-12': { o: [0, 5000, 2000], d: [200, 0, 0] }, '2026-03': { l: [900, 0, 0] } },
  latest: [['o', 's', '2026-12-10', 5000, 100, '0000000007-26-000050', 1]],
};
const readAll = (facts: Row[], more: Record<string, Row[] | 'broken'> = {}) => readCompanyFacts(database({ company_facts: facts, ...more }), 'nwr', { now: NOW });
const read = async (facts: Row[], more: Record<string, Row[] | 'broken'> = {}) => (await readAll(facts, more)).facts;

describe('readCompanyFacts', () => {
  it('gives each fact with its source and the day it was read', async () => {
    const facts = await read([
      fact('does', { text: 'Makes robots.', period: '2025-12-31' }),
      fact('runs', CHIEF, { source_url: FORM4, as_of: '2026-12-10' }),
      fact('sits', { cik: 7, town: 'Pittsburgh', state: 'PA', country: 'United States' }),
      fact('insiders', STRIP),
    ]);
    expect(facts.does).toEqual({ text: 'Makes robots.', yearEnded: '2025-12-31', filed: '2026-02-20', sourceUrl: REPORT, readAt: daysAgo(2) });
    expect(facts.runs).toEqual({
      name: 'Lisa Su', filed: '2026-12-10', sourceUrl: FORM4, readAt: daysAgo(2), since: '2014-10-08', wikidataUrl: 'https://www.wikidata.org/wiki/Q2',
      wikipediaUrl: 'https://en.wikipedia.org/wiki/Lisa_Su', linkedinUrl: 'https://www.linkedin.com/in/lisasu/',
    });
    expect(facts.sits).toEqual({ town: 'Pittsburgh', state: 'PA', country: 'United States', sourceUrl: REPORT, readAt: daysAgo(2) });
    expect(facts.insiders?.months).toEqual([
      { month: '2026-03', bought: 900, sold: 0, soldOnPlan: 0, byRole: [{ role: 'large owner', bought: 900, sold: 0, soldOnPlan: 0 }] },
      { month: '2026-12', bought: 200, sold: 5000, soldOnPlan: 2000, byRole: [
        { role: 'officer', bought: 0, sold: 5000, soldOnPlan: 2000 }, { role: 'director', bought: 200, sold: 0, soldOnPlan: 0 },
      ] },
    ]);
    expect(facts.insiders?.latest).toEqual([{
      role: 'officer', side: 'sold', filed: '2026-12-10', usd: 5000, shares: 100, onPlan: true,
      sourceUrl: 'https://www.sec.gov/Archives/edgar/data/7/000000000726000050/0000000007-26-000050-index.htm',
    }]);
  });

  it('shows nothing for a refused sentence, and the last good one as it was when a newer report is refused', async () => {
    const refused = { url: REPORT, version: 1, tries: 2 };
    expect((await read([fact('does', { refused })])).does).toBeUndefined();
    const good = { text: 'Makes robots.', period: '2025-12-31' };
    expect((await read([fact('does', { ...good, refused })])).does).toEqual((await read([fact('does', good)])).does);
  });

  it('keeps a trade whose price is only in a footnote, counted and with no dollars', async () => {
    const { insiders } = await read([fact('insiders', {
      ...STRIP,
      months: { '2026-12': { o: [0, 0, 0, 0, 1], d: [200, 0, 0, 1, 0] } },
      latest: [['o', 's', '2026-12-10', 0, 0, '0000000007-26-000050', 0, 5000], ['d', 'b', '2026-12-08', 200, 10, '0000000007-26-000049', 0, 30], ['l', 's', '2026-12-01', 0, 0, '', 0]],
    })]);
    expect(insiders?.months).toMatchObject([{ month: '2026-12', bought: 200, sold: 0, boughtNoPrice: 1, soldNoPrice: 1 }]);
    expect(insiders?.latest).toMatchObject([
      { role: 'officer', side: 'sold', usd: 0, shares: 0, sharesNoPrice: 5000 },
      { role: 'director', side: 'bought', usd: 200, shares: 10, sharesNoPrice: 30 },
    ]);
  });

  it('leaves out what was looked for and not certain, and tells it apart from a year with no trades', async () => {
    const facts = await read([fact('runs', null, { source_url: null, as_of: null }), fact('insiders', { from: '2026-01', to: '2026-12', months: {}, latest: [] })]);
    expect(Object.keys(facts)).toEqual(['insiders']);
    expect(facts.insiders).toMatchObject({ months: [], latest: [] });
  });

  it.each([
    ['who runs it', fact('runs', CHIEF, { source_url: FORM4, read_at: daysAgo(FACT_DAYS + 1) })],
    ['where it sits', fact('sits', { cik: 7, town: 'Pittsburgh', country: 'United States' }, { read_at: daysAgo(FACT_DAYS + 1) })],
    ['the insider strip', fact('insiders', STRIP, { read_at: daysAgo(INSIDER_DAYS + 1) })],
    ['a sentence from an annual report long replaced', fact('does', { text: 'Makes robots.' }, { as_of: '2025-02-20' })],
  ])('leaves out %s once it is too old', async (_what, row) => {
    expect(await read([row])).toEqual({});
  });

  it('gives a sentence from Wikipedia with its article and no filing day, and drops it once it is old', async () => {
    const article = 'https://en.wikipedia.org/wiki/Halcyon_Grid';
    const row = (days: number) => fact('does', { text: 'Builds batteries for the power grid.' }, { source_url: article, read_at: daysAgo(days) });
    expect((await read([row(2)])).does).toEqual({ text: 'Builds batteries for the power grid.', sourceUrl: article, readAt: daysAgo(2) });
    expect(await read([row(FACT_DAYS + 1)])).toEqual({});
  });

  it('never passes on a link that is not on its source\'s own site', async () => {
    const facts = await read([
      fact('does', { text: 'Makes robots.' }, { source_url: 'https://www.sec.gov.example/report' }),
      fact('runs', { ...CHIEF, wikipedia: '../evil?x', linkedin: '../../x', photo: { file: 'a.jpg' } }, { source_url: FORM4 }),
    ]);
    expect(facts.does).toBeUndefined();
    expect(facts.runs).toMatchObject({ name: 'Lisa Su' });
    expect([facts.runs?.wikipediaUrl, facts.runs?.linkedinUrl]).toEqual([undefined, undefined]);
  });

  it('tells a read that failed from a company nothing is known about', async () => {
    expect(await readCompanyFacts(database({ company_facts: 'broken' }), 'NWR', { now: NOW })).toEqual({ facts: {}, unread: 'all' });
    expect(await readAll([])).toEqual({ facts: {} });
  });

  it('treats a table that is not there yet as empty', async () => {
    const query: Record<string, unknown> = { then: (done: (result: unknown) => unknown) => Promise.resolve({ data: null, error: { code: 'PGRST205' } }).then(done) };
    for (const step of ['select', 'eq', 'in', 'limit']) query[step] = () => query;
    expect(await readCompanyFacts({ from: () => query }, 'NWR', { now: NOW })).toEqual({ facts: {} });
  });

  it('says when the filing gives the title as co-chief executive', async () => {
    expect((await read([fact('runs', { ...CHIEF, co: true }, { source_url: FORM4 })])).runs?.coChief).toBe(true);
    expect((await read([fact('runs', CHIEF, { source_url: FORM4 })])).runs).not.toHaveProperty('coChief');
  });

  it('names nobody while the filing and Wikidata do not agree', async () => {
    expect(await readAll([fact('runs', { waiting: true }, { source_url: FORM4 })])).toEqual({ facts: {} });
  });

  it.each([['2014', '2014'], ['2017-07', '2017-07'], ['2014-10-08', '2014-10-08'], ['July 2017', undefined]])('gives a start date of %s as %s', async (since, shown) => {
    expect((await read([fact('runs', { ...CHIEF, since }, { source_url: FORM4 })])).runs?.since).toBe(shown);
  });
});
