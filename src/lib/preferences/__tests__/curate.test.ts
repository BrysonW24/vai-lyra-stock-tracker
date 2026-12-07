import { describe, expect, it } from 'vitest';
import { CAP_BANDS } from '@/lib/models/lab';
import { BRIEFING_THEMES, STANDING_DESKS } from '@/lib/briefing';
import { curate } from '../curate';
import { CAP_TIERS, SUBJECTS, normaliseProfile } from '../profile';

const items = [
  { id: 'a', symbols: ['AAA'], theme: 'semiconductors', desk: 'news' },
  { id: 'b', symbols: ['BBB'], theme: 'power-grid', desk: 'news' },
  { id: 'c', symbols: ['CCC'], theme: 'other', desk: 'news' },
];
const noSizes = () => null;

describe('the shared choices', () => {
  it('uses the cap cut-offs Lyra already has', () => {
    expect(CAP_TIERS.map(({ id, minUsd, maxUsd }) => [id, minUsd, maxUsd])).toEqual(CAP_BANDS.slice(1).map((band) => [band.key, band.min, band.max]));
  });

  it('offers every briefing theme but "other", and every standing desk', () => {
    expect(SUBJECTS).toEqual(expect.arrayContaining([...BRIEFING_THEMES.filter((theme) => theme !== 'other'), ...STANDING_DESKS]));
  });
});

describe('normaliseProfile', () => {
  it('drops what it does not know and keeps symbols clean', () => {
    const profile = normaliseProfile({ capTiers: ['micro', 'huge'], subjects: ['crypto', '<script>'], holdings: ['$nvda', 'NVDA', 'not a ticker'] });
    expect(profile).toMatchObject({ capTiers: ['micro'], subjects: ['crypto'], holdings: ['NVDA'], detail: 'full', learning: true });
  });

  it('expires noticed interests and clears them when learning is off', () => {
    const now = Date.parse('2026-12-07T00:00:00Z');
    const noticed = [{ symbol: 'AAA', at: '2026-12-01T00:00:00Z' }, { symbol: 'BBB', at: '2026-10-01T00:00:00Z' }];
    expect(normaliseProfile({ noticed }, now).noticed.map((entry) => entry.symbol)).toEqual(['AAA']);
    expect(normaliseProfile({ noticed, learning: false }, now).noticed).toEqual([]);
  });
});

describe('curate', () => {
  it('lets a noticed interest reorder without counting as relevant', () => {
    const profile = normaliseProfile({ subjects: ['power-grid'], noticed: [{ symbol: 'CCC', at: new Date().toISOString() }] });
    const curated = curate(items, profile, noSizes);
    expect(curated.items.map((item) => item.id)).toEqual(['b', 'c', 'a']);
    expect(curated.relevance).toBeCloseTo(1 / 3);
  });

  it('does not score relevance for a reader with no picks', () => {
    expect(curate(items, normaliseProfile({}), noSizes)).toMatchObject({ relevance: null, note: '' });
  });

  it('never counts a company of unknown size as a size match', () => {
    const curated = curate(items, normaliseProfile({ capTiers: ['small'] }), noSizes);
    expect(curated.relevance).toBe(0);
    expect(curated.emptyTiers).toEqual(['small']);
  });
});
