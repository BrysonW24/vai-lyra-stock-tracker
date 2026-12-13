import { describe, expect, it } from 'vitest';
import { figuresIn, namesIn, proseOf, zestScore } from '@/lib/ai/eval/zest';

const facts = { symbol: 'ATLM', company: 'Atlas Mesh', score: 66, rsi: 41.2, macdHistogram: -0.18, distanceFromLowPct: 6.4 };

describe('zest', () => {
  it('a named, figured answer that says what changed and what to watch scores every part', () => {
    const answer = 'ATLM scores 66 with RSI at 41.2, back inside the reset band. The MACD histogram is still negative at -0.18 but improving. Watch whether it turns positive.';
    expect(zestScore('explain_signal', answer, facts)).toEqual({ score: 1, passed: ['specific', 'change', 'watch', 'plain', 'clean'], missed: [] });
  });
  it('filler and a generic disclaimer cost the clean part, and vague words cost specific', () => {
    const flat = 'The stock looks interesting. It is important to note that this is not financial advice.';
    const score = zestScore('explain_signal', flat, facts);
    expect(score.missed).toEqual(expect.arrayContaining(['specific', 'clean']));
    expect(score.score).toBeLessThanOrEqual(0.4);
  });
  it('stacked hedges in one sentence are not clean; one hedge is fine', () => {
    expect(zestScore('explain_signal', 'ATLM at 66 may possibly turn.', facts).missed).toContain('clean');
    expect(zestScore('explain_signal', 'ATLM at 66 could turn if the MACD crosses.', facts).passed).toContain('clean');
  });
  it('a long sentence is not plain', () => {
    const long = `ATLM scores 66 and ${'the setup keeps going on and on '.repeat(6)}until it stops.`;
    expect(zestScore('explain_signal', long, facts).missed).toContain('plain');
  });
  it('a figure the facts never gave does not make an answer specific', () => {
    expect(zestScore('explain_signal', 'ATLM could reach 40 soon.', facts).missed).toContain('specific');
  });
  it('scores only the parts that fit a feature, and nothing for Smart Money rows', () => {
    expect(zestScore('findings_view', '{"title": "Atlas Mesh contract", "note": "Atlas Mesh signed a contract."}', facts).passed).toEqual(['specific', 'plain', 'clean']);
    expect(zestScore('smart_money', '[]', facts)).toEqual({ score: null, passed: [], missed: [] });
  });
  it('reads the prose of a JSON answer and skips its ids and the follow-up list', () => {
    expect(proseOf('{"summary": "Two risks stand out", "citations": ["company:ATLM"], "confidence": 0.6}')).toBe('Two risks stand out.');
    expect(proseOf('ATLM scores 66.\nFOLLOW_UPS: ["Why?"]')).toBe('ATLM scores 66.');
  });
  it('a date is not a figure, and a trailing zero matches the plain figure', () => {
    expect([...figuresIn('On 2026-12-11 it scored 66.0 and fell 8.50%')]).toEqual(['66', '8.5']);
    expect(namesIn('The RSI for ATLM and Atlas Mesh').has('RSI')).toBe(false);
    expect(namesIn('The RSI for ATLM and Atlas Mesh')).toEqual(new Set(['ATLM', 'Atlas Mesh']));
  });
});
