import { describe, expect, it } from 'vitest';
import { AWARD_WINDOW_DAYS, awardReason, INSIDER_WINDOW_DAYS, MAX_NAMES, readSourcedReasons, usSymbols } from '@/lib/ingestion/sourced-reasons';

const NOW = new Date('2026-12-24T03:00:00Z');
const READ = '2026-12-23T22:10:00Z';
const filing = 'https://www.sec.gov/Archives/edgar/data/1/000000000026000001/form4.xml';
const award = 'https://www.usaspending.gov/award/CONT_AWD_1';

type Row = Record<string, unknown>;
interface Call { table: string; in: Record<string, readonly string[]>; overlaps?: string[]; gte?: [string, string]; limit?: number }

/** A stand-in for the two tables: it filters, orders and cuts as the read asks, and records what was asked. */
function fakeDb(tables: Record<string, Row[] | Error>) {
  const calls: Call[] = [];
  const db = {
    from(table: string) {
      const call: Call = { table, in: {} };
      calls.push(call);
      let found = tables[table];
      const query = {
        select: () => query,
        eq: (column: string, value: boolean) => { if (Array.isArray(found)) found = found.filter((r) => r[column] === value); return query; },
        in: (column: string, values: readonly string[]) => { call.in[column] = values; if (Array.isArray(found)) found = found.filter((r) => values.includes(r[column] as string)); return query; },
        overlaps: (column: string, values: string[]) => { call.overlaps = values; if (Array.isArray(found)) found = found.filter((r) => (r[column] as string[]).some((t) => values.includes(t))); return query; },
        gte: (column: string, value: string) => { call.gte = [column, value]; if (Array.isArray(found)) found = found.filter((r) => typeof r[column] === 'string' && (r[column] as string) >= value); return query; },
        order: (column: string) => { if (Array.isArray(found)) found = [...found].sort((a, b) => String(b[column]).localeCompare(String(a[column]))); return query; },
        limit: (count: number) => { call.limit = count; if (Array.isArray(found)) found = found.slice(0, count); return query; },
        then: (resolve: (value: { data: unknown; error: unknown }) => unknown) =>
          Promise.resolve(found instanceof Error ? { data: null, error: { message: found.message } } : { data: found ?? [], error: null }).then(resolve),
      };
      return query;
    },
  };
  return { db, calls };
}

const buy = (patch: Row = {}): Row => ({
  accession: '0000000000-26-000001', symbol: 'NVDA', owner_cik: 99, role: 'director', traded_on: '2026-12-15', filed_on: '2026-12-17',
  shares: 1000, value_usd: 130000, planned: false, source_url: filing, read_at: READ, ...patch,
});
const won = (patch: Row = {}): Row => ({
  id: 'usa-1', kind: 'new_contract', agency: 'Department of Energy', recipient: 'NVIDIA CORPORATION', tickers: ['NVDA'], amount_usd: 42000000,
  amount_text: 'US$42.0M', award_date: '2026-11-02', source_url: award, read_at: READ, ...patch,
});

describe('sourced reasons for a list of names', () => {
  it('answers three names in one call with two table reads, newest first, and leaves out a name with nothing', async () => {
    const { db, calls } = fakeDb({
      insider_buys: [buy(), buy({ symbol: 'AMD', role: 'officer', traded_on: '2026-12-20', filed_on: '2026-12-22', value_usd: '250000.5' })],
      gov_awards: [won(), won({ id: 'usa-2', tickers: ['NVDA'], agency: 'Department of Defense', award_date: '2026-12-18', amount_usd: 9000000 })],
    });
    const reasons = await readSourcedReasons(db, ['nvda', 'AMD', 'MSFT', 'NVDA'], { now: NOW });

    expect(Object.keys(reasons).sort()).toEqual(['AMD', 'NVDA']);
    expect(reasons.AMD).toEqual([
      { kind: 'insider_buy', symbol: 'AMD', role: 'officer', date: '2026-12-20', dateIs: 'traded', valueUsd: 250000.5, shares: 1000, sourceUrl: filing, readAt: READ },
    ]);
    expect(reasons.NVDA.map((r) => [r.kind, r.date])).toEqual([['gov_award', '2026-12-18'], ['insider_buy', '2026-12-15'], ['gov_award', '2026-11-02']]);
    expect(reasons.NVDA[0]).toEqual({ kind: 'gov_award', symbol: 'NVDA', agency: 'Department of Defense', date: '2026-12-18', amountUsd: 9000000, sourceUrl: award, readAt: READ });
    expect(calls.map((c) => c.table).sort()).toEqual(['gov_awards', 'insider_buys']);
    expect(calls.find((c) => c.table === 'insider_buys')).toMatchObject({ in: { symbol: ['NVDA', 'AMD', 'MSFT'] }, gte: ['filed_on', '2026-11-24'], limit: 60 });
    expect(calls.find((c) => c.table === 'gov_awards')).toMatchObject({ overlaps: ['NVDA', 'AMD', 'MSFT'], gte: ['award_date', '2026-08-26'], limit: 60 });
  });

  it('never carries a person: only the role class, the figures, the date and the filing link', async () => {
    const { db } = fakeDb({ insider_buys: [buy({ owner_name: 'Jane Doe', officer_title: 'CEO' })], gov_awards: [] });
    const [reason] = (await readSourcedReasons(db, ['NVDA'], { now: NOW })).NVDA;
    expect(Object.keys(reason).sort()).toEqual(['date', 'dateIs', 'kind', 'readAt', 'role', 'shares', 'sourceUrl', 'symbol', 'valueUsd']);
  });

  it('keeps an older contract beside a run of newer purchases when each kind is counted apart', async () => {
    const buys = Array.from({ length: 8 }, (_, i) => buy({ accession: `0000000000-26-00001${i}`, owner_cik: 100 + i, source_url: `${filing}?${i}` }));
    const { db } = fakeDb({ insider_buys: buys, gov_awards: [won()] });
    const kinds = async (eachKind?: boolean) => (await readSourcedReasons(db, ['NVDA'], { now: NOW, perName: 5, eachKind })).NVDA.map((r) => r.kind);
    expect(await kinds(true)).toEqual([...Array<string>(5).fill('insider_buy'), 'gov_award']);
    // Without it, five in all, as every other caller has it.
    expect(await kinds()).toEqual(Array<string>(5).fill('insider_buy'));
  });

  it('leaves a figure out when it is not known, and never writes a zero', async () => {
    const { db } = fakeDb({
      insider_buys: [buy({ value_usd: 0, shares: null, traded_on: null })],
      gov_awards: [won({ amount_usd: null }), won({ id: 'usa-3', amount_usd: 'not a number', award_date: '2026-10-01' })],
    });
    const { NVDA } = await readSourcedReasons(db, ['NVDA'], { now: NOW, perName: 5 });
    expect(NVDA).toEqual([
      { kind: 'insider_buy', symbol: 'NVDA', role: 'director', date: '2026-12-17', dateIs: 'filed', sourceUrl: filing, readAt: READ },
      { kind: 'gov_award', symbol: 'NVDA', agency: 'Department of Energy', date: '2026-11-02', sourceUrl: award, readAt: READ },
      { kind: 'gov_award', symbol: 'NVDA', agency: 'Department of Energy', date: '2026-10-01', sourceUrl: award, readAt: READ },
    ]);
  });

  it('leaves out an award whose ticker is unsure: matched to no company, or to more than one', async () => {
    const { db } = fakeDb({
      insider_buys: [],
      gov_awards: [won({ tickers: ['NVDA', 'AMD'] }), won({ id: 'usa-4', tickers: [] }), won({ id: 'usa-5', tickers: ['AMD'], agency: 'NASA' })],
    });
    const reasons = await readSourcedReasons(db, ['NVDA', 'AMD'], { now: NOW });
    expect(reasons).toEqual({ AMD: [{ kind: 'gov_award', symbol: 'AMD', agency: 'NASA', date: '2026-11-02', amountUsd: 42000000, sourceUrl: award, readAt: READ }] });
  });

  it('leaves out a planned purchase, a filer of no named class, and anything without a date or its own source link', async () => {
    const { db } = fakeDb({
      insider_buys: [
        buy({ planned: true }), buy({ role: 'other' }), buy({ source_url: 'https://example.com/form4.xml' }),
        buy({ source_url: 'http://www.sec.gov/x' }), buy({ read_at: null }),
      ],
      gov_awards: [won({ award_date: null }), won({ source_url: 'https://usaspending.gov.example.com/award/1' }), won({ agency: '  ' })],
    });
    expect(await readSourcedReasons(db, ['NVDA'], { now: NOW })).toEqual({});
  });

  it('returns nothing older than its window or dated after today', async () => {
    const { db } = fakeDb({
      insider_buys: [buy({ traded_on: '2026-11-10', filed_on: '2026-11-25' }), buy({ traded_on: '2026-12-30', filed_on: '2026-12-23' })],
      gov_awards: [won({ award_date: '2026-08-25' }), won({ id: 'usa-6', award_date: '2026-08-26' })],
    });
    const { NVDA } = await readSourcedReasons(db, ['NVDA'], { now: NOW });
    expect(NVDA.map((r) => [r.kind, r.date])).toEqual([['gov_award', '2026-08-26']]);
    expect([INSIDER_WINDOW_DAYS, AWARD_WINDOW_DAYS]).toEqual([30, 120]);
  });

  it('keeps the newest few for one name', async () => {
    const { db } = fakeDb({ insider_buys: [1, 2, 3, 4, 5].map((n) => buy({ traded_on: `2026-12-1${n}`, filed_on: `2026-12-1${n + 1}` })), gov_awards: [] });
    expect((await readSourcedReasons(db, ['NVDA'], { now: NOW })).NVDA.map((r) => r.date)).toEqual(['2026-12-15', '2026-12-14', '2026-12-13']);
    expect((await readSourcedReasons(db, ['NVDA'], { now: NOW, perName: 1 })).NVDA).toHaveLength(1);
  });

  it('does not let a busy name crowd out a quiet one, in either table', async () => {
    const day = (n: number) => `2026-12-${String(24 - (n % 14)).padStart(2, '0')}`;
    const { db, calls } = fakeDb({
      insider_buys: [...Array.from({ length: 70 }, (_, n) => buy({ traded_on: day(n), filed_on: day(n) })), buy({ symbol: 'AMD', traded_on: '2026-12-01', filed_on: '2026-12-02' })],
      gov_awards: [...Array.from({ length: 70 }, (_, n) => won({ id: `usa-${n}`, award_date: day(n) })), won({ id: 'usa-q', tickers: ['MSFT'], award_date: '2026-09-15' })],
    });
    const reasons = await readSourcedReasons(db, ['NVDA', 'AMD', 'MSFT'], { now: NOW });
    expect(reasons.NVDA).toHaveLength(3);
    expect(reasons.AMD.map((r) => [r.kind, r.date])).toEqual([['insider_buy', '2026-12-01']]);
    expect(reasons.MSFT.map((r) => [r.kind, r.date])).toEqual([['gov_award', '2026-09-15']]);
    const again = calls.filter((c) => c.limit === 20);
    expect(again.map((c) => [c.table, ...(c.in.symbol ?? c.overlaps ?? [])]).sort()).toEqual([
      ['gov_awards', 'AMD'], ['gov_awards', 'MSFT'], ['insider_buys', 'AMD'], ['insider_buys', 'MSFT'],
    ]);
  });

  it('does not spend a name\'s share of rows on purchases that are never shown', async () => {
    const { db, calls } = fakeDb({
      insider_buys: [...Array.from({ length: 30 }, () => buy({ planned: true, filed_on: '2026-12-22' })), ...Array.from({ length: 30 }, () => buy({ role: 'other', filed_on: '2026-12-22' })), buy({ traded_on: '2026-12-03', filed_on: '2026-12-04' })],
      gov_awards: [],
    });
    expect((await readSourcedReasons(db, ['NVDA'], { now: NOW })).NVDA.map((r) => r.date)).toEqual(['2026-12-03']);
    expect(calls).toHaveLength(2);
  });

  it('still answers from one table when the other cannot be read', async () => {
    const { db } = fakeDb({ insider_buys: new Error('relation "insider_buys" does not exist'), gov_awards: [won()] });
    expect((await readSourcedReasons(db, ['NVDA'], { now: NOW })).NVDA.map((r) => r.kind)).toEqual(['gov_award']);
  });

  it('reads nothing for no database, no names, or names that are not US tickers', async () => {
    const { db, calls } = fakeDb({ insider_buys: [buy()], gov_awards: [won()] });
    expect(await readSourcedReasons(null, ['NVDA'], { now: NOW })).toEqual({});
    expect(await readSourcedReasons(db, [], { now: NOW })).toEqual({});
    expect(await readSourcedReasons(db, ['CBA.AX', ' ', '^GSPC'], { now: NOW })).toEqual({});
    expect(calls).toHaveLength(0);
    expect(usSymbols(['brk-b', 'BRK-B', 'CBA.AX'])).toEqual(['BRK-B']);
    expect(usSymbols(Array.from({ length: 40 }, (_, n) => `T${n}`))).toHaveLength(MAX_NAMES);
  });

  it('says what was bought in the record\'s own words, and nothing when the record does not say', async () => {
    const { db } = fakeDb({
      insider_buys: [],
      gov_awards: [
        won({ summary: 'WAREHOUSE ROBOTS FOR THE US ARMY' }),
        won({ id: 'usa-2', award_date: '2026-11-01', summary: 'See statement of work' }),
        won({ id: 'usa-3', award_date: '2026-10-31', summary: null }),
        won({ id: 'usa-4', award_date: '2026-10-30', kind: 'contract', source_url: 'https://www.usaspending.gov/award/CONT_AWD_4', summary: 'Department of Energy contract award to NVIDIA CORPORATION.' }),
      ],
    });
    const { NVDA } = await readSourcedReasons(db, ['NVDA'], { now: NOW, perName: 5 });
    expect(NVDA.map((r) => (r.kind === 'gov_award' ? r.purpose : 'not an award'))).toEqual(['Warehouse robots for the US army', undefined, undefined, undefined]);
    expect(NVDA.filter((r) => 'purpose' in r)).toHaveLength(1);
  });

  it('takes off a record\'s opening, so what was bought leads', async () => {
    const purposeOf = async (summary: string) => {
      const { db } = fakeDb({ insider_buys: [], gov_awards: [won({ summary })] });
      const [award] = (await readSourcedReasons(db, ['NVDA'], { now: NOW })).NVDA;
      return award!.kind === 'gov_award' ? award!.purpose : 'not an award';
    };
    // Real openings from USAspending records of 2026.
    expect(await purposeOf('THE PURPOSE OF THIS BLANKET PURCHASE AGREEMENT (BPA) ORDER/CALL IS TO SUPPORT THE U.S. CITIZENSHIP AND IMMIGRATION SERVICES\' (USCIS) OFFICE OF INFORMATION TECHNOLOGY')).toBe('Support the U.S. citizenship and immigration services\' (USCIS) office of information technology');
    expect(await purposeOf('THE PURPOSE OF THIS DELIVERY ORDER IS TO PURCHASE 230 CAT 2 UNITS WITH A ONE-YEAR WARRANTY.')).toBe('Purchase 230 cat 2 units with a one-year warranty.');
    expect(await purposeOf('The purpose of this award is for repairs at the museum')).toBe('Repairs at the museum');
    // A long record keeps every word: 219 letters here.
    const long = `Repair ${'and overhaul '.repeat(16)}work`;
    expect(await purposeOf(long)).toBe(long);
    // Anything else stays as its record wrote it.
    expect(await purposeOf('Purpose built trailers for the Navy')).toBe('Purpose built trailers for the Navy');
    expect(await purposeOf('The purpose of this requisition is to: 1. Buy spares')).toBe('The purpose of this requisition is to: 1. Buy spares');
  });

  it('shows no small company contract until the first night has been checked by hand', async () => {
    const { db } = fakeDb({ gov_awards: [won({ id: 'small-1', kind: 'small_contract' })] });
    expect(await readSourcedReasons(db, ['NVDA'], { now: NOW })).toEqual({});
    // Then it is dated by its signing, never as the day work starts.
    const reason = awardReason(won({ kind: 'small_contract' }), new Set(['NVDA']));
    expect(reason).toMatchObject({ kind: 'gov_award', date: '2026-11-02' });
    expect(Object.keys(reason!)).not.toContain('dateIs');
  });

  it('says when the date is the day work starts, and lists a contract stored twice once, by its signing date', async () => {
    const { db } = fakeDb({
      insider_buys: [],
      gov_awards: [
        won({ id: 'usa-nvda-1', kind: 'contract', award_date: '2026-11-20' }),
        won({ id: 'new-1', award_date: '2026-11-02' }),
        won({ id: 'usa-nvda-2', kind: 'contract', award_date: '2026-10-05', source_url: 'https://www.usaspending.gov/award/CONT_AWD_2' }),
      ],
    });
    const { NVDA } = await readSourcedReasons(db, ['NVDA'], { now: NOW, perName: 5 });
    expect(NVDA.map((r) => [r.date, r.kind === 'gov_award' && r.dateIs])).toEqual([['2026-11-02', undefined], ['2026-10-05', 'started']]);
  });

  it('keeps every award that links only to the source\'s front page', async () => {
    const front = { source_url: 'https://www.usaspending.gov/' };
    const { db } = fakeDb({ insider_buys: [], gov_awards: [won({ ...front }), won({ ...front, id: 'usa-9', kind: 'contract', award_date: '2026-10-05' })] });
    expect((await readSourcedReasons(db, ['NVDA'], { now: NOW })).NVDA).toHaveLength(2);
  });
});
