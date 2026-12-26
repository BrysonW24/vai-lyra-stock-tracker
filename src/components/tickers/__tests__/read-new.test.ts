import { describe, expect, it, vi } from 'vitest';
import { readNew } from '@/components/tickers/read-new';
import { sourcedWatchReasons, whatIsNew } from '@/components/tickers/what-is-new';

/** The page's own read, over stored rows as the two tables hold them, for a made-up company. */
const mocks = vi.hoisted(() => ({ client: vi.fn() }));
vi.mock('@/lib/supabase/server', () => ({ createSupabaseServerClient: mocks.client }));

const DAY = 24 * 60 * 60 * 1000;
const daysAgo = (days: number) => new Date(Date.now() - days * DAY).toISOString().slice(0, 10);

function stored(tables: Record<string, unknown[]>) {
  return {
    from: (table: string) => {
      const answer = { data: tables[table] ?? [], error: null };
      const query: Record<string, unknown> = { then: (resolve: (value: typeof answer) => unknown) => Promise.resolve(answer).then(resolve) };
      for (const step of ['select', 'in', 'eq', 'gte', 'overlaps', 'order', 'limit']) query[step] = () => query;
      return query;
    },
  };
}

describe('what the stock page reads for its two cards', () => {
  it('shows an older contract to both when eight newer insider purchases are stored', async () => {
    mocks.client.mockResolvedValue(stored({
      insider_buys: Array.from({ length: 8 }, (_, i) => ({
        accession: `0000000000-26-00000${i}`, symbol: 'NWR', owner_cik: 100 + i, role: 'officer', traded_on: daysAgo(4), filed_on: daysAgo(3),
        shares: 100, value_usd: 50_000, planned: false, source_url: `https://www.sec.gov/Archives/edgar/data/1/00000000002600000${i}/form4.xml`, read_at: new Date().toISOString(),
      })),
      gov_awards: [{
        id: 'usa-1', kind: 'new_contract', agency: 'Environmental Protection Agency', recipient: 'NORTHWIND ROBOTICS INC', tickers: ['NWR'], amount_usd: 7_000_000,
        award_date: daysAgo(60), source_url: 'https://www.usaspending.gov/award/CONT_AWD_1', read_at: new Date().toISOString(),
      }],
    }));
    const found = await readNew('NWR');
    expect(whatIsNew(found).map((row) => row.kind)).toEqual(['insider', 'insider', 'insider', 'insider', 'insider', 'contract']);
    const [contract] = sourcedWatchReasons(found);
    // The chip says the day as well as the amount.
    expect(contract!.short).toMatch(/^Environmental Protection Agency contract, US\$7\.0m so far \(read \d{1,2} [A-Z][a-z]{2}\), (signed|work from) \d{1,2} [A-Z][a-z]{2}/);
    expect(contract!.long).toMatch(/^Environmental Protection Agency contract, signed /);
  });
});
