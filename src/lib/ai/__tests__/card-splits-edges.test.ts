/** Edges of the split reading: nothing unchecked is valued, partial totals say so, and nothing else is lost. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { soloHoldingsForModel } from '../solo-book';
import { renderContextCard, withoutSplitDoubt } from '../card-grounding';
import { buildGrounding } from '../chat-context';
import type { ContextCard } from '../context-card';
import { demoDashboardData } from '@/lib/demo-data';

const NOW = Date.parse('2026-12-07T00:00:00Z');
const split = { splits: [{ date: '2026-06-10', factor: 10, label: '10-for-1' }], closes: {} };
const answers = (actions: Record<string, unknown>) =>
  vi.stubGlobal('fetch', vi.fn(async (url: string) => (url === '/api/holdings/actions' ? Response.json({ actions }) : Response.json({}, { status: 500 }))));

const card = (holding: Record<string, unknown>) =>
  ({ currency: 'USD', holdings: [{ symbol: 'NVDA', quantity: 100, value: null, weightPct: null, plan: 'unpriced', stop: null, target: null, ...holding }], openRules: [], goal: null }) as unknown as ContextCard;

afterEach(() => vi.unstubAllGlobals());

describe('split reading edges', () => {
  it('values no undated record when a split is recent and its price cannot be read', async () => {
    answers({ AAA: split });
    const [sent] = await soloHoldingsForModel([{ symbol: 'AAA', quantity: 10, averageBuyPrice: 1000 }], NOW);
    expect(sent.split).toBe('unchecked');
  });

  it('leaves a name the split read was never asked about as it was typed', async () => {
    answers({});
    const [sent] = await soloHoldingsForModel([{ symbol: 'BBB', quantity: 10, averageBuyPrice: 5 }], NOW);
    expect(sent).toEqual({ symbol: 'BBB', quantity: 10, averageBuyPrice: 5 });
  });

  it('says which holding a book total leaves out', () => {
    const [first, second] = demoDashboardData.portfolio;
    const data = withoutSplitDoubt({ ...demoDashboardData, portfolio: [{ ...first, symbol: 'NVDA' }, { ...second, symbol: 'AMD' }] }, card({ split: 'unchecked' }));
    const header = buildGrounding(data, new Date(NOW)).split('\n').find((line) => line.startsWith('HOLDINGS ('))!;
    expect(header).toContain('Not in this total, because it may not account for a share split: NVDA');
  });

  it('speaks of a stop or target only when the reader set one', () => {
    expect(renderContextCard(card({ split: 'converted' }))).not.toMatch(/stop|target/);
    expect(renderContextCard(card({ split: 'converted', levelsLeftOut: true }))).toContain('written before or after the split');
  });
});
