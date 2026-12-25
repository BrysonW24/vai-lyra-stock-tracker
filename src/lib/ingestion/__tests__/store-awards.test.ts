import { describe, expect, it, vi } from 'vitest';
import type { GovAward } from '@/lib/gov-awards';
import { awardRow, isLiveAward, storeLiveAwards } from '@/lib/ingestion/store-awards';
import { normaliseAward } from '@/lib/ingestion/usaspending';

const live: GovAward = normaliseAward(
  { 'Award ID': 'W911', 'Recipient Name': 'Acme', 'Awarding Agency': 'Army', 'Award Amount': 5_000_000, 'Start Date': '2026-11-30', generated_internal_id: 'CONT_AWD_W911_9700' },
  { symbol: 'ACME', recipient: 'Acme', theme: 'defence' },
);
const sample: GovAward = { ...live, id: 'sample-1' };

describe('stored government awards', () => {
  it('link to the award record when USAspending gave its id, with name and time read', () => {
    const row = awardRow(live, '2026-12-10T13:00:00Z');
    expect(row).toMatchObject({ source_name: 'USAspending', source_url: 'https://www.usaspending.gov/award/CONT_AWD_W911_9700', read_at: '2026-12-10T13:00:00Z', award_date: '2026-11-30' });
  });

  it('stores the figure as a number too, and nothing when the source gave none', () => {
    expect(awardRow(live, 'now')).toMatchObject({ amount_text: '$5M', amount_usd: 5_000_000 });
    expect(awardRow({ ...live, amountUsd: null }, 'now').amount_usd).toBeNull();
    expect(awardRow({ ...live, amountUsd: undefined }, 'now').amount_usd).toBeNull();
  });

  it('keeps only live awards, not the curated sample', async () => {
    const upsert = vi.fn(async () => ({ error: null }));
    const client = { from: () => ({ upsert }) };
    expect(isLiveAward(sample)).toBe(false);
    expect(await storeLiveAwards(client, [live, sample], 'now')).toBe(1);
    expect((upsert.mock.calls[0] as unknown[][])[0]).toHaveLength(1);
  });

  it('never throws when the table is missing or there is no client', async () => {
    expect(await storeLiveAwards(null, [live], 'now')).toBe(0);
    const bad = { from: () => ({ upsert: async () => ({ error: { message: 'relation "gov_awards" does not exist' } }) }) };
    expect(await storeLiveAwards(bad, [live], 'now')).toBe(0);
  });
});
