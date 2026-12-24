/** A move reads properly in a sentence a model wrote. The same cases are asserted of the workers' copy in tests/test_move_wording.py. */
import { describe, expect, it } from 'vitest';
import contract from '../../../../../contracts/guardrails/move-wording.json';
import { moveWording } from '@/lib/ai/guardrails/move-wording';
import { guardProse } from '@/lib/ai/guardrails/prose';
import { paragraphs } from '@/lib/updates/view';

describe('a move in a sentence a model wrote', () => {
  it.each(contract.cases)('$wrote', ({ wrote, reads }) => {
    expect(moveWording(wrote)).toBe(reads);
    expect(moveWording(reads)).toBe(reads);
  });

  it.each(contract.same)('leaves alone: %s', (sentence) => {
    expect(moveWording(sentence)).toBe(sentence);
  });
});

describe('where a reader meets it', () => {
  const facts = 'semiconductors up 3.2% on average, led by AMD up 6.6%';
  const wrote = 'Semiconductors carried the session, posting up 3.2% on average. AMD led that group with up 6.6%.';
  const reads = 'Semiconductors carried the session, up 3.2% on average. AMD led that group, up 6.6%.';

  it('leaves the guard every written answer passes through reading properly', () => {
    expect(guardProse(wrote, [facts])).toMatchObject({ ok: true, text: reads, strippedFigures: [] });
  });

  it('puts right a read that was stored before this, and keeps its paragraphs', () => {
    expect(paragraphs(`${wrote}\n\nNo setups changed.`)).toEqual([reads, 'No setups changed.']);
  });

  it('passes the check made when a read is published, signed figures included', () => {
    const text = 'The session was weak, with a median move of -7.7%. AMD fell.';
    expect(guardProse(text, ['Median move on the session: down 7.7%.'])).toMatchObject({ ok: true, text, strippedFigures: [] });
  });
});
