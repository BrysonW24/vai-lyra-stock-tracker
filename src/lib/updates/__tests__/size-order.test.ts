/**
 * Board row 330: company sizes chosen at sign-up were saved but did not order any read. In the
 * briefing the items about a company of a chosen size now come first inside their group.
 */
import { describe, expect, it } from 'vitest';
import vector from '../../../../contracts/updates/personalise-vector.json';
import { itemFromPayload, type BriefingItem } from '@/lib/briefing';
import { tierForMarketCapM } from '@/lib/preferences/size';
import type { CapTier } from '@/lib/preferences/profile';
import { personalise } from '../personalise';

const items = vector.items.map(itemFromPayload).filter((item): item is BriefingItem => item !== null);
const first = items[0]!;
const named = (headline: string, ticker: string): BriefingItem => ({ ...first, headline, ticker, lyraSymbols: [] });
const big = named('Big one', 'MEGA');
const small = named('Small one', 'TINY');
const mid = named('Mid one', 'MIDI');
const sizes: Record<string, CapTier> = { MEGA: 'mega', TINY: 'small', MIDI: 'mid' };
const sizeOf = (symbol: string): CapTier | null => sizes[symbol] ?? null;

describe('tierForMarketCapM', () => {
  it('maps US$ millions onto the chosen tiers and says nothing without a figure', () => {
    expect(tierForMarketCapM(150)).toBe('micro');
    expect(tierForMarketCapM(1_000)).toBe('small');
    expect(tierForMarketCapM(5_000)).toBe('mid');
    expect(tierForMarketCapM(50_000)).toBe('large');
    expect(tierForMarketCapM(3_000_000)).toBe('mega');
    expect([tierForMarketCapM(null), tierForMarketCapM(undefined), tierForMarketCapM(0), tierForMarketCapM(Number.NaN)]).toEqual([null, null, null, null]);
  });
});

describe('the briefing orders by the sizes the reader chose', () => {
  const order = [big, small, mid];
  it('puts items about a chosen size first, keeps the rest in place, and says how many', () => {
    const cut = personalise(order, { holdings: [], topics: [], capTiers: ['mid', 'small'], sizeOf });
    expect(cut.topicItems.map((item) => item.headline)).toEqual(['Small one', 'Mid one', 'Big one']);
    expect(cut.sizeMatched).toBe(2);
    expect(cut.note).toContain('2 items about the company sizes you chose');
  });

  it('changes nothing when no size is chosen or sizes are unknown', () => {
    const plain = personalise(order, { holdings: [], topics: [] });
    expect(plain.topicItems.map((item) => item.headline)).toEqual(['Big one', 'Small one', 'Mid one']);
    expect(plain.sizeMatched).toBe(0);
    expect(personalise(order, { holdings: [], topics: [], capTiers: ['micro'], sizeOf: () => null }).topicItems).toEqual(order);
  });

  it('orders inside the holdings group too, and holdings still lead', () => {
    const cut = personalise([big, small, mid], { holdings: ['MEGA', 'MIDI', 'TINY'], topics: [], capTiers: ['mid'], sizeOf });
    expect(cut.holdingsItems.map((item) => item.headline)).toEqual(['Mid one', 'Big one', 'Small one']);
  });
});
