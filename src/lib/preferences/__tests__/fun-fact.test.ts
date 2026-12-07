import { describe, expect, it } from 'vitest';
import { eligibleFacts, factMessage, nextFact, type Fact } from '../fun-fact';

const fact = (id: string, extra: Partial<Fact> = {}): Fact => ({ id, body: `Body ${id}.`, source: 'A source', url: 'https://example.com/x', ...extra });
const picks = { subjects: [], capTiers: [] };

describe('fun facts', () => {
  it('only takes sourced facts with no advice in them, from the real library', () => {
    const facts = eligibleFacts();
    expect(facts.length).toBeGreaterThan(0);
    expect(facts.every((entry) => entry.source && entry.url.startsWith('https://'))).toBe(true);
    expect(eligibleFacts([fact('a', { url: 'http://x' }), fact('b', { body: 'You should buy NVDA now.' }), fact('c')]).map((entry) => entry.id)).toEqual(['c']);
  });

  it('repeats nothing until all have been had', () => {
    const library = [fact('1'), fact('2'), fact('3')];
    let seen: string[] = [];
    const sent: string[] = [];
    for (let n = 0; n < 4; n += 1) {
      const picked = nextFact(seen, picks, library)!;
      sent.push(picked.fact.id);
      seen = picked.seen;
    }
    expect(sent).toEqual(['1', '2', '3', '1']);
    expect(seen).toEqual(['1']);
  });

  it('prefers one about what the person follows', () => {
    const library = [fact('1'), fact('2', { subjects: ['semiconductors'] })];
    expect(nextFact([], { subjects: ['semiconductors'], capTiers: [] }, library)!.fact.id).toBe('2');
  });

  it('always names its source', () => {
    expect(factMessage(fact('1'))).toContain('Source: A source - https://example.com/x');
  });
});
