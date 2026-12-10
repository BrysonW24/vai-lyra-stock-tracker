import { describe, expect, it } from 'vitest';
import { parseChatReply, readerSymbols } from '@/lib/ai/prompts/chat';

/** Row 461: the follow-up line was shown raw and the chips came back empty. */
const GENERAL = 'FOLLOW_UPS: How does the score work? || What does RSI mean? || How are alerts sent?';

describe('follow-ups in a chat answer', () => {
  it('splits the exact marker line into three chips and never leaves it in the text', () => {
    const out = parseChatReply(`The score is a 0-100 read of an oversold turn.\n${GENERAL}`, false);
    expect(out.answer).toBe('The score is a 0-100 read of an oversold turn.');
    expect(out.suggestions).toEqual(['How does the score work?', 'What does RSI mean?', 'How are alerts sent?']);
    expect(out.answer).not.toMatch(/FOLLOW|\|\|/i);
  });

  it.each([
    ['run on after the answer on the same line', `The score is a 0-100 read. ${GENERAL}`],
    ['bold', `The score is a 0-100 read.\n\n**FOLLOW_UPS:** How does the score work? || What does RSI mean? || How are alerts sent?`],
    ['hyphenated and lower case', `The score is a 0-100 read.\nfollow-ups: How does the score work? || What does RSI mean? || How are alerts sent?`],
    ['on their own lines', `The score is a 0-100 read.\nFOLLOW_UPS:\n- How does the score work?\n- What does RSI mean?\n- How are alerts sent?`],
  ])('also handles the marker %s', (_name, text) => {
    const out = parseChatReply(text, false);
    expect(out.answer).toBe('The score is a 0-100 read.');
    expect(out.suggestions).toEqual(['How does the score work?', 'What does RSI mean?', 'How are alerts sent?']);
  });

  it('drops chips that name a ticker a visitor with no book never mentioned', () => {
    const text = 'Lyra scans for oversold names.\nFOLLOW_UPS: What drives MSFT? || Is NVDA cheap? || How is POWL placed? || What does RSI mean?';
    const visitor = readerSymbols({ conversation: [{ role: 'user', content: 'What does Lyra do?' }] });
    const out = parseChatReply(text, false, visitor);
    expect(out.suggestions).toEqual(['What does RSI mean?']);
    expect(out.answer).toBe('Lyra scans for oversold names.');
  });

  it('keeps a chip that names a ticker the reader wrote or holds', () => {
    const text = 'Noted.\nFOLLOW_UPS: How is NVDA placed? || What about MSFT?';
    const reader = readerSymbols({ conversation: [{ role: 'user', content: 'Tell me about NVDA' }], deviceBook: '- NVDA, 10 shares' });
    expect(parseChatReply(text, false, reader).suggestions).toEqual(['How is NVDA placed?']);
  });

  it('leaves an answer with no marker untouched', () => {
    const out = parseChatReply('Just an answer.', false);
    expect(out).toEqual({ answer: 'Just an answer.', suggestions: [], action: null });
  });
});
