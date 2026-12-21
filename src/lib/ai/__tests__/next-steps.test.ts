import { describe, expect, it } from 'vitest';
import { asksForAdvice } from '@/lib/ai/advice-question';
import { guardProse } from '@/lib/ai/guardrails/prose';
import { NO_INTERESTS, namedIn, nextSteps, type ReaderInterests } from '@/lib/ai/next-steps';
import { SUBJECTS } from '@/lib/preferences/profile';

const me: ReaderInterests = {
  holdings: ['NVDA', 'TXN'],
  watching: ['ADBE'],
  noticed: ['SWKS'],
  facts: ['I work near the AMD campus'],
  subjects: ['semiconductors'],
};
const texts = (input: Parameters<typeof nextSteps>[0]) => nextSteps(input).map((step) => step.text);

describe('next steps', () => {
  it('opens with the reader\'s own names, one per list', () => {
    expect(nextSteps(me).map((step) => [step.from, step.symbol])).toEqual([['holding', 'NVDA'], ['watchlist', 'ADBE'], ['noticed', 'SWKS']]);
  });

  it('leads with the name just asked about, never repeats the question, and moves on each turn', () => {
    const first = nextSteps({ ...me, asked: ['How is ADBE doing today?'] });
    expect(first[0]).toEqual({ text: 'How does the scan read ADBE?', from: 'question', symbol: 'ADBE' });
    expect(first.map((step) => step.symbol)).toEqual(['ADBE', 'TXN', 'SWKS']);

    const second = texts({ ...me, asked: ['Hello', 'How does the scan read ADBE?'] });
    expect(second[0]).toBe('What does ADBE do?');
  });

  it('uses a remembered name and a followed subject when the lists run out', () => {
    expect(texts({ ...NO_INTERESTS, facts: me.facts, subjects: me.subjects, scanned: ['AMD'] })).toEqual([
      'What has changed on AMD?',
      'What is the scan showing in semiconductors?',
      'Which names are strong setups right now?',
    ]);
    expect(texts({ ...NO_INTERESTS, facts: me.facts, scanned: ['AMD'] }).join(' ')).not.toContain('campus');
  });

  it('offers only scan questions to someone with nothing saved, and nothing general with no model', () => {
    expect(texts(NO_INTERESTS)).toEqual(['Which names are strong setups right now?', 'What does the market look like today?', 'What does the score mean?']);
    expect(texts({ ...NO_INTERESTS, general: false })).toEqual([]);
    expect(texts(NO_INTERESTS).join(' ')).not.toMatch(/\bmy\b/i);
  });

  it('reads tickers only where they are written as tickers', () => {
    expect(namedIn('Is it on? I asked about NVDA, BHP.AX and A', new Set(['NVDA', 'BHP.AX', 'IT', 'ON', 'A']))).toEqual(['NVDA', 'BHP.AX']);
  });

  it('keeps AI technology out of the company rows, including a Solo NVDA answer', () => {
    const names = new Set(['NVDA', 'AI', 'BHP.AX']);
    expect(namedIn('NVDA fell as efficiency gains in AI models flattened demand for compute power.', names)).toEqual(['NVDA']);
    expect(namedIn('AI infrastructure and generative AI', names)).toEqual([]);
    expect(namedIn('Compare NVDA with C3.ai, $AI and BHP.AX', names)).toEqual(['NVDA', 'AI', 'BHP.AX']);
    expect(namedIn('AI chips or $AI?', names)).toEqual(['AI']);
    expect(namedIn('C3.ai', new Set(['NVDA']))).toEqual([]);
    expect(nextSteps({ ...NO_INTERESTS, asked: ['What has changed in AI infrastructure?'], scanned: ['AI'] })
      .some((step) => step.symbol === 'AI')).toBe(false);
  });

  it('never words a step as advice, for any list or subject', () => {
    const inputs: Parameters<typeof nextSteps>[0][] = [
      NO_INTERESTS,
      me,
      { ...me, asked: ['NVDA?'] },
      { ...me, asked: ['x', 'How does the scan read NVDA?'] },
      { ...NO_INTERESTS, holdings: ['NVDA', 'TXN'] },
      ...SUBJECTS.map((subject) => ({ ...NO_INTERESTS, subjects: [subject] })),
    ];
    const all = inputs.flatMap((input) => nextSteps(input, 20)).map((step) => step.text);
    expect(all.filter((text) => text.startsWith('What is the scan showing in')).length).toBeGreaterThanOrEqual(SUBJECTS.length);
    for (const text of all) {
      expect(asksForAdvice(text), text).toBe(false);
      expect(guardProse(text, [text]).ok, text).toBe(true);
      expect(text, text).not.toMatch(/\b(buy|sell|trim|exit)\b/i);
    }
  });
});
