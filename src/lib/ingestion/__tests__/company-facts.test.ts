import { describe, expect, it } from 'vitest';
import { FACT_DAYS, INSIDER_DAYS, readCompanyFacts, SIZE_DAYS, type FactsDb } from '../company-facts';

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

describe('the rank by size', () => {
  const NAMES = ['NWR', 'AAA', 'BBB', 'CCC', 'DDD', 'EEE'];
  const sits = (symbol: string, cik: number, more: Row = {}) => fact('sits', { cik, sic: '3569', industry: 'Industrial Machinery', town: 'X', country: 'Y' }, { symbol, ...more });
  const size = (symbol: string, millions: number | null, more: Row = {}): Row => ({ symbol, market_cap_m: millions, currency: 'USD', profiled_at: daysAgo(3), ...more });
  const ticker = (symbol: string, more: Row = {}): Row => ({ symbol, is_active: true, scan_enabled: true, ...more });
  const group = NAMES.map((name, at) => sits(name, 7 + at));
  const tickers = NAMES.map((name) => ticker(name));
  const caps = [size('NWR', 9600), size('AAA', 20_000), size('BBB', 500), size('CCC', 400), size('DDD', 300), size('EEE', 200)];
  const rank = async (facts: Row[], scanned: Row[], sizes: Row[]) => (await read(facts, { stock_tickers: scanned, reference_stocks: sizes })).rank;

  it('is its place among the scanned companies in the same industry', async () => {
    expect(await rank(group, tickers, caps)).toEqual({
      place: 2, of: 6, withoutSize: 0, industry: 'Industrial Machinery', sizeUsd: 9.6e9, sizesReadAt: daysAgo(3),
    });
  });

  it('counts two share classes as one company', async () => {
    const twice = await rank([...group, sits('AAB', 8)], [...tickers, ticker('AAB')], [...caps, size('AAB', 20_500)]);
    expect(twice).toMatchObject({ place: 2, of: 6 });
  });

  it('says how many have no size in US dollars instead of ranking past them silently', async () => {
    const more = await rank([...group, sits('EUR', 90), sits('OLD', 91)], [...tickers, ticker('EUR'), ticker('OLD')],
      [...caps, size('EUR', 99_000, { currency: 'EUR' }), size('OLD', 99_000, { profiled_at: daysAgo(SIZE_DAYS + 1) })]);
    expect(more).toMatchObject({ place: 2, of: 6, withoutSize: 2 });
  });

  it.each(['stock_tickers', 'reference_stocks'])('says so when %s could not be read, and keeps the other facts', async (table) => {
    const answer = await readAll(group, { stock_tickers: tickers, reference_stocks: caps, [table]: 'broken' });
    expect(answer.unread).toBe('rank');
    expect(Object.keys(answer.facts)).toEqual(['sits']);
  });

  it('is left out with fewer than five others, when its own size is unknown, or when it is not scanned', async () => {
    expect(await rank(group.slice(0, 5), tickers, caps)).toBeUndefined();
    expect(await rank(group, tickers.slice(0, 5), caps)).toBeUndefined();
    expect(await rank(group, tickers, caps.slice(1))).toBeUndefined();
    expect(await rank([...group, sits('FFF', 92)], [ticker('NWR', { scan_enabled: false }), ...tickers.slice(1), ticker('FFF')], [...caps, size('FFF', 5)])).toBeUndefined();
  });
});
