import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { cardOwnsBook, renderContextCard } from '@/lib/ai/card-grounding';
import { madeUpCard } from './fixtures/context-card';

describe('the context card as chat reads it', () => {
  it('is word for word what the chat eval cases show the model', () => {
    const set = JSON.parse(readFileSync(join(process.cwd(), 'lyra-evals/sets/chat.json'), 'utf8')) as { cases: Array<{ id: string; input: { card?: string } }> };
    const cases = set.cases.filter((entry) => entry.id.startsWith('card-'));
    expect(cases).toHaveLength(2);
    for (const entry of cases) expect(entry.input.card).toBe(renderContextCard(madeUpCard));
  });

  it("dates a price by its own exchange: Thursday afternoon in New York is Thursday's, though it is Friday in Sydney", () => {
    const [amd, nvda] = madeUpCard.holdings!;
    const block = renderContextCard({ ...madeUpCard, holdings: [{ ...amd, priceAsOf: '2026-12-10T20:30:00Z' }, { ...nvda, symbol: 'BHP.AX', priceAsOf: '2026-12-10T23:30:00Z' }] });
    expect(block).toContain('$131.20 USD on Thu, 10 Dec');
    expect(block).toMatch(/- BHP\.AX: .* on Fri, 11 Dec/);
  });

  it('leaves out what the reader was sent, so an old figure cannot be repeated', () => {
    expect(renderContextCard(madeUpCard)).not.toContain('999');
  });

  it('gives no values or closes when any holding is unpriced, so the scan stays the one source', () => {
    const [amd, nvda] = madeUpCard.holdings!;
    const card = { ...madeUpCard, holdings: [amd, { ...nvda, value: null, weightPct: null }] };
    expect(cardOwnsBook(card)).toBe(false);
    const block = renderContextCard(card);
    expect(block).not.toContain('worth');
    expect(block).not.toContain('131.20');
    expect(block).toContain('their stop $140.00 USD');
  });

  it('never calls an unread book an empty one, and says nothing when there is nothing', () => {
    expect(renderContextCard({ ...madeUpCard, holdings: null, openRules: null, goal: null })).toContain('Do not say they have none');
    expect(renderContextCard({ ...madeUpCard, holdings: [], openRules: [], goal: null })).toBe('');
  });
});
