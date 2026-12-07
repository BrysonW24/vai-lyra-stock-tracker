import { afterEach, describe, expect, it, vi } from 'vitest';
import levels from '../../../../../contracts/guardrails/levels.json';
import type { CardHolding, ContextCard } from '@/lib/ai/context-card';
import { adviceFindings, predictionFindings } from '@/lib/ai/guardrails/engine';
import { levelFor } from '../levels';
import { contextFor, cuesFor, NO_FIGURE, type MarketEvent, type ThemeFact } from '../notes';

const NOW = Date.parse('2026-12-07T02:00:00Z');

const holding = (symbol: string, weightPct: number | null): CardHolding => ({
  symbol, quantity: 1, value: null, weightPct, price: null, priceCurrency: null, priceAsOf: null, plan: 'no_plan', stop: null, target: null,
});

const card = (holdings: CardHolding[], watch: string[] = [], subjects: string[] = []): ContextCard => ({
  version: 1, builtAt: '2026-12-07T02:00:00Z', currency: 'AUD', timeZone: 'Australia/Sydney', slots: null,
  holdings, goal: null, follows: { watch, subjects, capTiers: [] }, openRules: [], messages: [], ratings: [], unread: [],
});

const event = (over: Partial<MarketEvent> = {}): MarketEvent => ({
  id: 'e1', occurredAt: '2026-12-06T01:00:00Z', headline: 'US congressional hearing involving Nvidia', symbols: ['NVDA'],
  themes: ['semiconductors'], sourceName: 'Example Wire', sourceUrl: 'https://example.com/hearing', ...over,
});

const reader = card([holding('NVDA', 22.4)], ['TSM', 'ZZZZ']);
const options = { themeMembers: { semiconductors: ['NVDA', 'TSM'] }, nowMs: NOW, cues: true };

afterEach(() => vi.unstubAllEnvs());

describe('the level gate', () => {
  it.each(levels.table)('$why', ({ subjects, names, cues, level, ask }) => {
    const made = card(Array.from({ length: names }, (_, i) => holding(`N${i}`, null)), [], Array.from({ length: subjects }, (_, i) => `s${i}`));
    expect(levelFor(made, cues)).toEqual({ level, ask });
  });

  it('keeps cues off unless the server turns them on', () => {
    expect(levelFor(reader).level).toBe(1);
    expect(cuesFor(reader, [event()], { themeMembers: {}, nowMs: NOW })).toEqual([]);
    vi.stubEnv('LYRA_CUES', 'on');
    expect(levelFor(reader).level).toBe(2);
  });
});

describe('take a look cues', () => {
  it('says what happened, which names it touches and why, and nothing else', () => {
    const [cue] = cuesFor(reader, [event()], options);
    expect(cue.text).toBe(
      'US congressional hearing involving Nvidia, 6 December (Example Wire: https://example.com/hearing). You hold NVDA, 22% of your book. You watch TSM, in the same theme. See NVDA.',
    );
    expect(cue.basedOn).toBe('your NVDA holding, your TSM watch, the event of 6 December');
    expect(adviceFindings(cue.text)).toEqual([]);
    expect(predictionFindings(cue.text)).toEqual([]);
  });

  it.each([
    ['no source', event({ sourceUrl: '' })],
    ['older than 14 days', event({ occurredAt: '2026-11-01T00:00:00Z' })],
    ['touches nothing of theirs', event({ symbols: ['AMD'], themes: [] })],
    ['a forecast in the headline', event({ headline: 'Nvidia shares will fall after the hearing' })],
    ['an instruction in the headline', event({ headline: 'You should rebalance out of Nvidia' })],
  ])('stays quiet: %s', (_why, made) => {
    expect(cuesFor(reader, [made], options)).toEqual([]);
  });

  it('sends one per event per name and at most three a day', () => {
    const many = ['a', 'b', 'c', 'd'].map((id) => event({ id }));
    expect(cuesFor(reader, many, options)).toHaveLength(3);
    expect(cuesFor(reader, many, { ...options, sentToday: 2 })).toHaveLength(1);
    expect(cuesFor(reader, [event()], { ...options, seen: new Set(['e1:NVDA', 'e1:TSM']) })).toEqual([]);
  });
});

describe('context', () => {
  const fact: ThemeFact = {
    theme: 'robotics', measure: 'Revenue of the followed companies', value: 110, unit: 'US$ billion', period: 'the September quarter',
    priorValue: 100, yearAgoValue: 88, sourceName: 'Company filings', sourceUrl: 'https://example.com/filings', published: '2026-11-20T00:00:00Z',
  };

  it('works out both changes in code and names the source', () => {
    expect(contextFor('robotics', [fact], NOW)).toEqual([
      'Revenue of the followed companies: 110 US$ billion for the September quarter; +10% on the quarter, +25% on the year. Source: Company filings, 20 November (https://example.com/filings).',
    ]);
  });

  it('says so when there is no sourced, recent figure', () => {
    expect(contextFor('robotics', [{ ...fact, sourceUrl: '' }], NOW)).toEqual([NO_FIGURE]);
    expect(contextFor('robotics', [{ ...fact, published: '2026-01-01T00:00:00Z' }], NOW)).toEqual([NO_FIGURE]);
    expect(contextFor('space', [fact], NOW)).toEqual([NO_FIGURE]);
  });
});
