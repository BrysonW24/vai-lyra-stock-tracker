import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { guardProse } from '@/lib/ai/guardrails/prose';
import { madeUpCard } from './fixtures/context-card';

const buildContextCard = vi.hoisted(() => vi.fn());
vi.mock('@/lib/ai/context-card', () => ({ buildContextCard }));

import { cardMessageLines } from '@/lib/ai/card-lines';

const client = {} as SupabaseClient;
const lines = (symbol?: string) => cardMessageLines(client, 'user-1', symbol);

describe('the context card as a message reads it', () => {
  beforeEach(() => {
    buildContextCard.mockReset();
    buildContextCard.mockResolvedValue({ ...madeUpCard, follows: { watch: ['TSM'], subjects: [], capTiers: [] } });
  });

  it('reads the card for that reader and says one thing about the name in the message', async () => {
    expect(await lines('amd')).toEqual(['AMD is in your book, 33.06% of it, at or below your stop.']);
    expect(buildContextCard).toHaveBeenCalledWith(client, 'user-1');
    expect(await lines('NVDA')).toEqual(['NVDA is in your book, 66.94% of it.']);
    expect(await lines('TSM')).toEqual(['TSM is on your watchlist.']);
    expect(await lines('MSFT')).toEqual([]);
  });

  it('with no name, says what is past a level and how far the goal is, with no money amounts and no advice', async () => {
    const said = await lines();
    expect(said).toEqual(['In your book, at or below your stop: AMD.', 'You are 28.8% of the way to your goal.']);
    const all = [...said, ...(await lines('AMD'))].join(' ');
    expect(all).not.toContain('$');
    expect(guardProse(all, [all]).ok).toBe(true);
  });

  it('says nothing for an empty card, an unread book or a failed read', async () => {
    buildContextCard.mockResolvedValue({ ...madeUpCard, holdings: [], goal: null, follows: { watch: [], subjects: [], capTiers: [] } });
    expect(await lines()).toEqual([]);
    buildContextCard.mockResolvedValue({ ...madeUpCard, holdings: null, goal: null, follows: { watch: ['AMD'], subjects: [], capTiers: [] } });
    expect(await lines('AMD')).toEqual([]);
    buildContextCard.mockRejectedValue(new Error('down'));
    expect(await lines('AMD')).toEqual([]);
  });
});
