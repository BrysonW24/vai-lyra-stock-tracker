/** Charts' Markets and Commodities tabs read Lyra's own record of each close, and nothing else. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CHARTED_WINDOW_DAYS, chartedInstruments, readChartedCloses } from '@/lib/world/charted';
import { resetRecordedClosesForTests } from '@/lib/world/stored';

/** Thursday 24 December 2026, 2pm in Sydney. */
const NOW = Date.parse('2026-12-24T03:00:00Z');
const URL_ = 'https://db.example';
const KEY = 'anon';

const row = (symbol: string, session_date: string, close: number | string) => ({ symbol, session_date, close });

/** A database that answers each read with the rows for the symbols it was asked for. */
function database(rows: ReturnType<typeof row>[]) {
  return vi.fn(async (input: RequestInfo | URL) => {
    const asked = decodeURIComponent(String(input));
    return new Response(JSON.stringify(rows.filter((r) => asked.includes(`"${r.symbol}"`))), { status: 200 });
  }) as unknown as typeof fetch;
}

beforeEach(() => resetRecordedClosesForTests());

describe('what each tab draws', () => {
  it('Markets is the featured indices on the board and Commodities is the commodities Lyra records', () => {
    const markets = chartedInstruments('Markets');
    expect(markets.map((i) => i.label)).toEqual(expect.arrayContaining(['S&P 500', 'ASX 200', 'Nikkei 225']));
    expect(markets.every((i) => i.kind === 'index' && i.featured && !i.offBoard)).toBe(true);
    expect(chartedInstruments('Commodities').map((i) => i.label)).toEqual(['Gold', 'Crude oil', 'Silver', 'Copper', 'Natural gas', 'Platinum']);
  });

  it('one read stays under the 1,000 rows the database returns at most', () => {
    // About five sessions in every seven calendar days.
    const sessions = Math.ceil((CHARTED_WINDOW_DAYS * 5) / 7);
    expect(chartedInstruments('Markets').length * sessions).toBeLessThan(1000);
    expect(chartedInstruments('Commodities').length * sessions).toBeLessThan(1000);
  });
});

describe('readChartedCloses', () => {
  it('names the unit of every commodity it can draw, and none for an index', async () => {
    const all = [...chartedInstruments('Markets'), ...chartedInstruments('Commodities')];
    const read = await readChartedCloses(NOW, database(all.flatMap(({ symbol }) => [row(symbol, '2026-12-22', 10), row(symbol, '2026-12-23', 11)])), URL_, KEY);
    expect(read.status).toBe('ok');
    if (read.status !== 'ok') return;
    expect(read.series).toHaveLength(all.length);
    expect(read.series.filter((s) => (s.kind === 'commodity') !== Boolean(s.per)).map((s) => s.name)).toEqual([]);
  });

  it('returns each recorded series oldest first, with the day of every close', async () => {
    const fetchImpl = database([
      row('GC=F', '2026-12-23', '4545.10'),
      row('GC=F', '2026-12-21', 4490),
      row('GC=F', '2026-12-22', 4500.5),
      row('^GSPC', '2026-12-22', 6800),
      row('^GSPC', '2026-12-23', 6845.5),
    ]);
    const read = await readChartedCloses(NOW, fetchImpl, URL_, KEY);
    expect(read.status).toBe('ok');
    if (read.status !== 'ok') return;
    expect(read.series).toEqual([
      { symbol: '^GSPC', name: 'S&P 500', tab: 'Markets', kind: 'index', days: ['2026-12-22', '2026-12-23'], closes: [6800, 6845.5] },
      { symbol: 'GC=F', name: 'Gold', tab: 'Commodities', kind: 'commodity', per: 'troy ounce', days: ['2026-12-21', '2026-12-22', '2026-12-23'], closes: [4490, 4500.5, 4545.1] },
    ]);
  });

  it('asks only for its own symbols, six months back, and never for a live price', async () => {
    const fetchImpl = database([]);
    await readChartedCloses(NOW, fetchImpl, URL_, KEY);
    const calls = (fetchImpl as unknown as ReturnType<typeof vi.fn>).mock.calls.map(([input]) => decodeURIComponent(String(input)));
    expect(calls).toHaveLength(2);
    expect(calls.every((call) => call.startsWith(`${URL_}/rest/v1/world_sessions?`))).toBe(true);
    expect(calls.every((call) => call.includes('session_date=gte.2026-06-24'))).toBe(true);
    expect(calls.some((call) => call.includes('"GC=F","CL=F"'))).toBe(true);
  });

  it('draws silver, copper, natural gas and platinum once two closes are recorded', async () => {
    const rows = ['SI=F', 'HG=F', 'NG=F', 'PL=F'].flatMap((symbol) => [row(symbol, '2026-12-22', '4.10'), row(symbol, '2026-12-23', '4.25')]);
    const read = await readChartedCloses(NOW, database(rows), URL_, KEY);
    expect(read.status === 'ok' && read.series.map((s) => [s.name, s.tab, s.kind, s.per, s.closes])).toEqual(
      [['Silver', 'troy ounce'], ['Copper', 'pound'], ['Natural gas', 'million BTU'], ['Platinum', 'troy ounce']].map(([name, per]) => [name, 'Commodities', 'commodity', per, [4.1, 4.25]]),
    );
  });

  it('leaves out a series with one recorded close, or none: there is no line to draw', async () => {
    const read = await readChartedCloses(NOW, database([row('CL=F', '2026-12-23', 57.8), row('GC=F', '2026-12-22', 4500), row('GC=F', '2026-12-23', 4545)]), URL_, KEY);
    expect(read.status === 'ok' && read.series.map((s) => s.name)).toEqual(['Gold']);
  });

  it('drops a close that is not a price rather than drawing it', async () => {
    const read = await readChartedCloses(NOW, database([row('GC=F', '2026-12-21', 4490), row('GC=F', '2026-12-22', 0), row('GC=F', '2026-12-23', 4545)]), URL_, KEY);
    expect(read.status === 'ok' && read.series[0]).toMatchObject({ days: ['2026-12-21', '2026-12-23'], closes: [4490, 4545] });
  });

  it('says the read failed when the database refuses, and when it cannot be reached', async () => {
    const refused = vi.fn(async () => new Response('no', { status: 500 })) as unknown as typeof fetch;
    expect(await readChartedCloses(NOW, refused, URL_, KEY)).toEqual({ status: 'failed' });
    resetRecordedClosesForTests();
    const down = vi.fn(async () => { throw new Error('network'); }) as unknown as typeof fetch;
    expect(await readChartedCloses(NOW, down, URL_, KEY)).toEqual({ status: 'failed' });
  });

  it('says failed when only one of the two reads came back, so a tab is never shown as empty by mistake', async () => {
    const half = vi.fn(async (input: RequestInfo | URL) =>
      decodeURIComponent(String(input)).includes('"GC=F"') ? new Response('no', { status: 500 }) : new Response(JSON.stringify([row('^GSPC', '2026-12-22', 6800), row('^GSPC', '2026-12-23', 6845)]), { status: 200 }),
    ) as unknown as typeof fetch;
    expect(await readChartedCloses(NOW, half, URL_, KEY)).toEqual({ status: 'failed' });
  });

  it('with no database, as on Solo, there is nothing to read and nothing is asked', async () => {
    const fetchImpl = database([]);
    expect(await readChartedCloses(NOW, fetchImpl, '', '')).toEqual({ status: 'none' });
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
