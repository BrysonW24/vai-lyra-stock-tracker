/**
 * One set of words for a score that may not exist: "no score yet", "first scan", "no change". A
 * missing score is never 0 and a first scan is never "+0" or "flat", on any screen or in what the AI
 * is told; and a first scan sorts after every real change.
 */
import { describe, expect, it } from 'vitest';
import { byChangeDesc, byScoreDesc, changeText, knownParts, knownScores, scorePhrase, scoreText } from '@/lib/score-words';
import { actionStateFacts } from '@/lib/action-state-facts';
import { signalChangeLabel } from '@/lib/updates/signal-change-words';
import { buildGrounding, buildSoloDeviceGrounding } from '@/lib/ai/chat-context';
import { demoDashboardData } from '@/lib/demo-data';
import { buildLocalPortfolioHoldings, buildLocalWatchlistRows } from '@/lib/local-dashboard';
import type { DashboardData, SignalRow } from '@/types/scanner';

describe('the words', () => {
  it('says a score, or "no score yet"', () => {
    expect(scoreText(72)).toBe('72');
    expect(scoreText(null)).toBe('no score yet');
  });

  it('says a change, "no change", "first scan", or "no score yet" - never "+0"', () => {
    expect(changeText(3, 72)).toBe('+3');
    expect(changeText(-2, 72)).toBe('-2');
    expect(changeText(0, 72)).toBe('no change');
    expect(changeText(null, 72)).toBe('first scan');
    expect(changeText(null, null)).toBe('no score yet');
  });

  it('puts the two together for lists and grounding', () => {
    expect(scorePhrase(72, 3)).toBe('score 72 +3');
    expect(scorePhrase(72, 0)).toBe('score 72, no change');
    expect(scorePhrase(72, null)).toBe('score 72, first scan');
    expect(scorePhrase(null, null)).toBe('no score yet');
  });

  it('leaves a missing score or part out of a map, never as 0', () => {
    expect(knownScores([{ symbol: 'A', score: 50 }, { symbol: 'B', score: null }])).toEqual({ A: 50 });
    expect(knownParts({ rsiScore: 20, macdScore: null, priceLocationScore: 0, trendScore: 3, volumeScore: null })).toEqual({ rsiScore: 20, priceLocationScore: 0, trendScore: 3 });
  });
});

describe('sorting', () => {
  it('puts a first scan after every real change, falls included, and a scoreless row last by score', () => {
    const rows = [
      { symbol: 'FIRST', score: 60, scoreDelta: null },
      { symbol: 'DOWN', score: 50, scoreDelta: -4 },
      { symbol: 'FLAT', score: 40, scoreDelta: 0 },
      { symbol: 'UP', score: 30, scoreDelta: 5 },
      { symbol: 'NONE', score: null, scoreDelta: null },
    ];
    expect([...rows].sort(byChangeDesc).map((row) => row.symbol)).toEqual(['UP', 'FLAT', 'DOWN', 'FIRST', 'NONE']);
    expect([...rows].sort(byScoreDesc).map((row) => row.symbol)).toEqual(['FIRST', 'DOWN', 'FLAT', 'UP', 'NONE']);
  });
});

describe('readers that once said "+0" or 0', () => {
  const base = demoDashboardData.signals[0]!;
  const first: SignalRow = { ...base, symbol: 'FRST', scoreDelta: null };
  const none: SignalRow = { ...base, symbol: 'NONE', score: null, scoreDelta: null };

  it('states the facts as first scan or no score yet', () => {
    expect(actionStateFacts(first).change).toBe('first scan');
    expect(actionStateFacts(none)).toMatchObject({ score: 'no score yet', change: 'no score yet' });
    expect(actionStateFacts({ ...base, scoreDelta: 3 }).change).toBe('+3 points');
    expect(actionStateFacts({ ...base, scoreDelta: 0 }).change).toBe('no change');
  });

  it('publishes no score change for a first scan or a scoreless row', () => {
    expect(signalChangeLabel(first)).toBeNull();
    expect(signalChangeLabel(none)).toBeNull();
  });

  it('never tells the AI "+0" or "score null" for a first scan or a missing score', () => {
    const grounding = buildGrounding({ ...demoDashboardData, signals: [first, none] }, new Date('2026-12-17T00:00:00Z'));
    expect(grounding).toContain('FRST: score');
    expect(grounding).toContain('first scan');
    expect(grounding).toContain('NONE: no score yet');
    expect(grounding).not.toMatch(/FRST: score \d+ \+0|score null|NONE: score/);
  });
});

describe("Solo's rows", () => {
  const base = demoDashboardData.signals[0]!;
  const first: SignalRow = { ...base, symbol: 'FRST', scoreDelta: null };

  it('carry a first scan as null and a name with no signal as no score, never 0', () => {
    const holdings = buildLocalPortfolioHoldings(
      [{ symbol: 'FRST', quantity: 1, averageBuyPrice: 10 }, { symbol: 'ZZZZ', quantity: 1, averageBuyPrice: 10 }],
      [first],
      { ZZZZ: { price: 50, currency: 'USD' } },
    );
    expect(holdings.find((h) => h.symbol === 'FRST')).toMatchObject({ signalScore: first.score, scoreDelta: null });
    expect(holdings.find((h) => h.symbol === 'ZZZZ')).toMatchObject({ signalScore: null, scoreDelta: null });
    const [watch] = buildLocalWatchlistRows([{ symbol: 'FRST', targetBuyPrice: 100 }], [first]);
    expect(watch).toMatchObject({ signalScore: first.score, scoreDelta: null });
  });

  it('tell the copilot "first scan", never "+0"', () => {
    const text = buildSoloDeviceGrounding(
      { holdings: [{ symbol: 'FRST', quantity: 1, averageBuyPrice: 10 }], watchlist: [{ symbol: 'FRST' }] },
      { signals: [first] } as unknown as DashboardData,
    );
    expect(text).toContain(`score ${first.score}, first scan`);
    expect(text).not.toContain('+0');
  });
});

