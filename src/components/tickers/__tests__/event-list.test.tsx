// @vitest-environment jsdom
/** The full list behind "Everything older": every kind Lyra stores, no cut-off by age, and a failed read said as one. */
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EventList } from '../EventList';
import { eventRows, eventsFor, eventsNow, MOST_OF_A_KIND } from '../read-events';

const kept = vi.hoisted(() => ({ quarters: vi.fn(), index: vi.fn(), filed: vi.fn() }));
vi.mock('@/lib/sec/read', () => ({ keptQuarters: kept.quarters, quartersAreDue: () => false, readQuarters: vi.fn() }));
vi.mock('@/lib/sec/filings-live', () => ({ keptFilingIndex: kept.index, keptFilingsOf: kept.filed }));
const server = vi.hoisted(() => ({ db: null as unknown }));
vi.mock('@/lib/supabase/server', () => ({ createSupabaseServerClient: async () => server.db }));

beforeEach(() => { kept.quarters.mockResolvedValue(null); kept.index.mockResolvedValue(null); kept.filed.mockResolvedValue(null); });
afterEach(cleanup);

/** 2pm on 25 December in Sydney. */
const NOW = new Date('2026-12-25T03:00:00Z');
type Row = Record<string, unknown>;
const buy = (filed: string, more: Row = {}): Row => ({
  symbol: 'NWR', role: 'officer', traded_on: filed, filed_on: filed, shares: '100', value_usd: '50000', planned: false,
  source_url: `https://www.sec.gov/Archives/edgar/data/1/${filed}/form4.xml`, read_at: '2026-12-24T00:00:00Z', ...more,
});
const award = (day: string, id: number, more: Row = {}): Row => ({
  kind: 'new_contract', agency: 'Department of Energy', recipient: 'NORTHWIND ROBOTICS INC', tickers: ['NWR'], amount_usd: '7000000', award_date: day, summary: 'Warehouse robots',
  source_url: `https://www.usaspending.gov/award/CONT_AWD_${id}`, read_at: '2026-12-24T00:00:00Z', ...more,
});
/** A made-up database that applies the filters it is given, so a read that forgets one gets the wrong rows. */
function database(tables: Record<string, Row[] | 'broken'>) {
  return {
    from(table: string) {
      const stored = tables[table] ?? [];
      let rows = stored === 'broken' ? [] : stored;
      const query: Row = {
        select: () => query,
        not: (column: string) => ((rows = rows.filter((row) => row[column] !== null)), query),
        // Newest first, with a missing day before every other, as Postgres orders them.
        order: (column: string) => ((rows = [...rows].sort((a, b) => (a[column] === null ? -1 : b[column] === null ? 1 : String(b[column]).localeCompare(String(a[column]))))), query),
        eq: (column: string, value: unknown) => ((rows = rows.filter((row) => row[column] === value)), query),
        overlaps: (column: string, values: string[]) => ((rows = rows.filter((row) => (row[column] as string[]).some((one) => values.includes(one)))), query),
        limit: (count: number) => ((rows = rows.slice(0, count)), query),
        then: (done: (answer: unknown) => unknown) => Promise.resolve(stored === 'broken' ? { data: null, error: { message: 'down' } } : { data: rows, error: null }).then(done),
      };
      return query;
    },
  };
}

describe('deals and funding in the list', () => {
  const S3 = { form: 'S-3', filed: '2026-12-02', covers: 'Registration statement', url: 'https://www.sec.gov/Archives/edgar/data/1/s3.htm' };

  it('lists them with the rest and says how far back they go', async () => {
    kept.filed.mockResolvedValue({ readAt: '2026-12-24T00:00:00Z', filings: [S3] });
    const read = await eventsFor(database({ insider_buys: [buy('2026-12-10')] }), 'NVDA', NOW);
    expect(read).toMatchObject({ items: [{ kind: 'funding', day: '2026-12-02' }], filings: 'read' });
    render(<EventList symbol="NVDA" {...read} />);
    expect(document.body.textContent).toContain('Deals and funding are from SEC filings in the last 30 days only.');
  });

  it('says they are missing when the filings were not read, and that Lyra does not read them for a company it does not scan', async () => {
    const read = await eventsFor(database({}), 'NVDA', NOW);
    expect(read.filings).toBe('unread');
    render(<EventList symbol="NVDA" {...read} />);
    expect(document.body.textContent).toContain('Deals and funding are missing here');
    cleanup();
    const outside = await eventsFor(database({}), 'NWR', NOW);
    expect(outside).not.toHaveProperty('filings');
    render(<EventList symbol="NWR" {...outside} />);
    expect(document.body.textContent).toContain("Lyra does not read this company's filings for deals or funding.");
  });
});

describe('what the list reads', () => {
  it('gives every kind, newest first, however old', async () => {
    const read = await eventsFor(database({ insider_buys: [buy('2026-12-10'), buy('2025-03-04')], gov_awards: [award('2019-05-30', 1), award('2026-01-15', 2)] }), 'nwr', NOW);
    expect(read.items.map((item) => [item.kind, item.day])).toEqual([['insider', '2026-12-10'], ['contract', '2026-01-15'], ['insider', '2025-03-04'], ['contract', '2019-05-30']]);
    expect(read).toMatchObject({ failed: [], cut: false });
  });

  it('keeps What is new\u2019s rules: no planned purchase, no other company, no day still to come', async () => {
    const read = await eventsFor(database({
      insider_buys: [buy('2026-12-10', { planned: true }), buy('2026-12-11', { symbol: 'EXA' })],
      gov_awards: [award('2026-12-26', 1), award('2026-12-25', 2), award('2026-10-01', 3, { tickers: ['NWR', 'EXA'] })],
    }), 'NWR', NOW);
    expect(read.items.map((item) => item.day)).toEqual(['2026-12-25']);
  });

  it('tells a kind that could not be read from one with nothing stored', async () => {
    expect(await eventsFor(database({ insider_buys: 'broken', gov_awards: [award('2026-01-15', 2)] }), 'NWR', NOW)).toMatchObject({ items: [{ kind: 'contract' }], failed: ['insider purchases'] });
    expect((await eventsFor(null, 'NWR', NOW)).failed).toEqual(['insider purchases', 'contracts']);
    expect(await eventsFor(database({}), 'NWR', NOW)).toEqual({ items: [], failed: [], cut: false });
  });

  it('says results are missing for a scanned company with none kept, and not for one read and found empty', async () => {
    expect((await eventsFor(database({}), 'NVDA', NOW)).failed).toEqual(['results']);
    kept.quarters.mockResolvedValue({ cik: 1, newestEnd: null, quarters: [] });
    expect((await eventsFor(database({}), 'NVDA', NOW)).failed).toEqual([]);
  });

  it('keeps every dated contract when many are stored with no day', async () => {
    const undated = Array.from({ length: MOST_OF_A_KIND }, (_, n) => award('', 100 + n, { award_date: null }));
    const read = await eventsFor(database({ gov_awards: [...undated, award('2026-01-15', 1), award('2025-01-15', 2)] }), 'NWR', NOW);
    expect(read.items.map((item) => item.day)).toEqual(['2026-01-15', '2025-01-15']);
    expect(read.cut).toBe(false);
  });

  it('asks nothing for an ASX company, and says when a kind was cut short', async () => {
    expect(await eventsFor(database({ insider_buys: 'broken' }), 'NWR.AX', NOW)).toEqual({ items: [], failed: [], cut: false });
    const many = Array.from({ length: MOST_OF_A_KIND + 1 }, (_, n) => award('2026-01-15', n));
    expect((await eventsFor(database({ gov_awards: many }), 'NWR', NOW)).cut).toBe(true);
  });
});

describe('when the newest rows do not come back', () => {
  const stored = { insider_buys: [buy('2026-12-10')], gov_awards: [award('2026-01-15', 2)] };
  const LATER = new Date(NOW.getTime() + 3_600_000);

  it('asks a second time before it gives up', async () => {
    const good = database(stored);
    let asked = 0;
    const slowStart = { from: (table: string) => (table === 'insider_buys' && (asked += 1) === 1 ? database({ insider_buys: 'broken' }).from(table) : good.from(table)) };
    const read = await eventsFor(slowStart, 'NWR', NOW);
    expect(asked).toBe(2);
    expect(read.items).toHaveLength(2);
    expect(read).toMatchObject({ failed: [] });
    expect(read.old).toBeUndefined();
  });

  it('keeps the last rows of that kind with the day they were read, and only for that company', async () => {
    const last = eventRows();
    await eventsFor(database(stored), 'NWR', NOW, last);
    const down = database({ ...stored, insider_buys: 'broken' });
    const read = await eventsFor(down, 'NWR', LATER, last);
    expect(read.items.map((item) => item.kind)).toEqual(['insider', 'contract']);
    expect(read).toMatchObject({ failed: [], old: [{ kind: 'insider purchases', day: '2026-12-25' }] });
    expect(await eventsFor(down, 'EXA', LATER, last)).toMatchObject({ items: [], failed: ['insider purchases'] });

    const { container } = render(<EventList symbol="NWR" {...read} />);
    expect(container.textContent).toContain('The newest insider purchases did not load.');
    expect(container.textContent).toMatch(/These are the last ones read, to .*25 Dec/);
    expect(screen.getAllByRole('button', { name: 'Try again' })).toHaveLength(1);
  });

  it('does not keep "nothing stored" as an answer, nor rows more than a day old', async () => {
    const last = eventRows();
    await eventsFor(database({}), 'NWR', NOW, last);
    const down = database({ insider_buys: 'broken', gov_awards: 'broken' });
    expect((await eventsFor(down, 'NWR', LATER, last)).failed).toEqual(['insider purchases', 'contracts']);
    await eventsFor(database(stored), 'NWR', NOW, last);
    expect(await eventsFor(down, 'NWR', new Date(NOW.getTime() + 2 * 86_400_000), last)).toMatchObject({ items: [], failed: ['insider purchases', 'contracts'] });
  });

  it('never brings back rows that a later read found gone, and leaves another company\u2019s alone', async () => {
    const last = eventRows();
    const both = { insider_buys: [buy('2026-12-10'), buy('2026-12-11', { symbol: 'EXA' })], gov_awards: [] };
    await eventsFor(database(both), 'NWR', NOW, last);
    await eventsFor(database(both), 'EXA', NOW, last);
    await eventsFor(database({}), 'NWR', LATER, last);
    const down = database({ insider_buys: 'broken' });
    expect(await eventsFor(down, 'NWR', LATER, last)).toMatchObject({ items: [], failed: ['insider purchases'] });
    expect(await eventsFor(down, 'EXA', LATER, last)).toMatchObject({ items: [{ kind: 'insider' }], failed: [] });
  });

  it('has the last rows for the next reader of the page', async () => {
    server.db = database(stored);
    await eventsNow('NWR');
    server.db = database({ insider_buys: 'broken', gov_awards: 'broken' });
    const read = await eventsNow('NWR');
    server.db = null;
    expect(read.items).toHaveLength(2);
    expect(read.old?.map(({ kind }) => kind)).toEqual(['insider purchases', 'contracts']);
  });

  it('offers Try again once, however many kinds are old or missing', () => {
    const old = [{ kind: 'contracts', day: '2026-12-24' }];
    for (const failed of [['insider purchases'], ['results'], []]) {
      const { container, unmount } = render(<EventList symbol="NWR" items={[]} cut={false} failed={failed} old={old} resultsOld={failed.length === 0} resultsReadAt="2026-12-23T00:00:00Z" />);
      expect(container.textContent).toContain('The newest contracts did not load.');
      expect(screen.getAllByRole('button', { name: 'Try again' })).toHaveLength(1);
      expect(screen.queryByText(/Nothing stored/)).toBeNull();
      unmount();
    }
  });
});

describe('the list', () => {
  const show = async (tables: Parameters<typeof database>[0]) => render(<EventList symbol="NWR" {...await eventsFor(database(tables), 'NWR', NOW)} />);

  it('puts the rows under their year, each opening its own source, and names the sources', async () => {
    const { container } = await show({ insider_buys: [buy('2026-12-10')], gov_awards: [award('2026-01-15', 2), award('2019-05-30', 1)] });
    expect(screen.getAllByRole('heading').map((heading) => heading.textContent)).toEqual(['2026', '2019']);
    const rows = within(screen.getByRole('region', { name: '2026' })).getAllByRole('link');
    expect(rows.map((row) => row.getAttribute('href'))).toEqual(['https://www.sec.gov/Archives/edgar/data/1/2026-12-10/form4.xml', 'https://www.usaspending.gov/award/CONT_AWD_2']);
    expect(rows.every((row) => row.getAttribute('target') === '_blank')).toBe(true);
    expect(container.textContent).toContain('Filings: SEC');
    expect(container.textContent).toContain('Contracts: USAspending');
  });

  it('says a failed read did not load, and never that there is nothing', async () => {
    await show({ insider_buys: 'broken', gov_awards: 'broken' });
    expect(screen.getByRole('alert').textContent).toContain('Insider purchases and contracts did not load.');
    expect(screen.queryByText(/Nothing stored/)).toBeNull();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
  });

  it('names three kinds in one sentence', () => {
    render(<EventList symbol="NVDA" items={[]} cut={false} failed={['insider purchases', 'contracts', 'results']} />);
    expect(screen.getByRole('alert').textContent).toContain('Insider purchases, contracts and results did not load.');
  });

  it('says so when nothing is stored', async () => {
    await show({});
    expect(screen.getByText('Nothing stored about NWR yet')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
  });

  it('while results are read, calls nothing missing or empty, and still names another kind that failed', () => {
    const { rerender } = render(<EventList symbol="NVDA" items={[]} cut={false} failed={['results']} waiting />);
    expect(screen.getByRole('status').textContent).toBe('Reading the latest results.');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByText(/Nothing stored/)).toBeNull();
    rerender(<EventList symbol="NVDA" items={[]} cut={false} failed={['contracts', 'results']} waiting />);
    expect(screen.getByRole('alert').textContent).toContain('Contracts did not load.');
  });

  it('says what became of the results under the list, so no row moves when they do not come', async () => {
    const { items } = await eventsFor(database({ gov_awards: [award('2026-01-15', 2)] }), 'NWR', NOW);
    const after = (line: HTMLElement) => Boolean(screen.getByRole('region', { name: '2026' }).compareDocumentPosition(line) & Node.DOCUMENT_POSITION_FOLLOWING);
    const { rerender } = render(<EventList symbol="NVDA" items={items} cut={false} failed={['results']} waiting />);
    expect(after(screen.getByRole('status'))).toBe(true);
    rerender(<EventList symbol="NVDA" items={items} cut={false} failed={['results']} />);
    expect(after(screen.getByRole('alert'))).toBe(true);
  });
});
