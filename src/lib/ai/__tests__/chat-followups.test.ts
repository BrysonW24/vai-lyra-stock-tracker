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

  it.each([
    ['on its own line', 'I can add ADBE to your portfolio.\nACTION: add_portfolio || ADBE'],
    ['before the follow-ups', `I can add ADBE to your portfolio.\nACTION: add_portfolio || ADBE\n${GENERAL}`],
    ['on the same line as the follow-ups', `I can add ADBE to your portfolio. ACTION: add_portfolio || ADBE ${GENERAL}`],
    ['after the follow-ups', `I can add ADBE to your portfolio.\n${GENERAL}\n**ACTION: add_portfolio || ADBE**`],
  ])('never shows a raw action line when actions are off: %s', (_name, text) => {
    const out = parseChatReply(text, false);
    expect(out.answer).toBe('I can add ADBE to your portfolio.');
    expect(out.action).toBeNull();
    expect(out.suggestions).toEqual(text.includes('FOLLOW_UPS') ? ['How does the score work?', 'What does RSI mean?', 'How are alerts sent?'] : []);
  });

  it('hides an action line it cannot read, and still reads a good one', () => {
    expect(parseChatReply('Noted.\nACTION: buy_now || ADBE || 5', true)).toEqual({ answer: 'Noted.', suggestions: [], action: null });
    expect(parseChatReply('Noted.\nACTION: add_watchlist || ADBE', true)).toEqual({ answer: 'Noted.', suggestions: [], action: { type: 'add_watchlist', symbol: 'ADBE' } });
    const prose = 'The next action: read the filing || wait for the close.';
    expect(parseChatReply(prose, false).answer).toBe(prose);
  });

  it.each(['Noted.\n- **ACTION** || add_watchlist || ADBE', 'Noted.\n> `ACTION`: add_watchlist', 'Noted. "ACTION": add_watchlist || ADBE', 'Noted.\nACTION: ADD_WATCHLIST || ADBE', 'Noted.\nACTION || log_trade || BUY || ADBE || 500'])('hides an action line dressed up as a list, a quote or code: %s', (text) => {
    expect(parseChatReply(text, false).answer).toBe('Noted.');
  });
  it.each(['The transaction: BUY || 5 shares was logged by you.', 'The next action: read the filing || wait for the close.', 'A REACTION: the shares fell 4%.'])('leaves a sentence that only has the word in it: %s', (text) => {
    expect(parseChatReply(text, false).answer).toBe(text);
  });
  // An action line names an action (add_watchlist, buy_now). The word in capitals with no such name is the answer's own.
  it.each([
    'PRICE ACTION: the shares fell 4% on Wednesday.',
    '**PRICE ACTION:** the shares fell 4% on Wednesday. RSI is 46.7.',
    'CORPORATE ACTION: a 10-for-1 split took effect on 10 June.',
    'There is no ACTION: the level is unchanged.',
    'RSI 46.7 | MACD 3.27 || ACTION || none',
    'CLASS ACTION: a suit was filed on 3 June against the company.',
  ])('keeps a sentence with the word in capitals and no action named: %s', (text) => {
    expect(parseChatReply(text, false).answer).toBe(text);
    expect(parseChatReply(text, true)).toEqual({ answer: text, suggestions: [], action: null });
  });

  it('drops chips that name a ticker a visitor with no book never mentioned', () => {
    const text = 'Lyra scans for oversold names.\nFOLLOW_UPS: What drives MSFT? || Is NVDA cheap? || How is AMD placed? || What does RSI mean?';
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

  it.each([
    'Here are some useful follow-ups: check the RSI and the MACD, then size the position. NVDA is volatile.',
    'You can ask follow-ups: anything about NVDA.',
  ])('does not cut ordinary prose that contains the word follow-ups: %s', (text) => {
    expect(parseChatReply(text, false)).toEqual({ answer: text, suggestions: [], action: null });
  });

  it.each(['What is DCA?', 'Explain the VIX', 'What is the RBA doing?', 'What is ESG?', 'Show YTD returns', 'How does ROI work?', 'What did the FOMC say?', 'EMA or SMA?'])(
    'keeps the chip "%s" - an acronym is not a ticker',
    (chip) => {
      const visitor = readerSymbols({ conversation: [{ role: 'user', content: 'hello' }] });
      expect(parseChatReply(`Ok.\nFOLLOW_UPS: ${chip} || What does RSI mean?`, false, visitor).suggestions).toEqual([chip, 'What does RSI mean?']);
    },
  );

  it.each(['FOLLOW-UPS:', 'FOLLOW UPS:'])('catches the all-capitals run-on marker %s mid-line', (marker) => {
    const out = parseChatReply(`The score is a 0-100 read. ${marker} How does the score work? || What does RSI mean?`, false);
    expect(out.answer).toBe('The score is a 0-100 read.');
    expect(out.suggestions).toEqual(['How does the score work?', 'What does RSI mean?']);
  });

  it.each(['Follow-ups', 'follow ups', 'Follow Ups'])('keeps mixed or lower case %s: mid-line as prose', (word) => {
    const text = `Some ideas. ${word}: check the RSI first.`;
    expect(parseChatReply(text, false).answer).toBe(text);
  });

  it('drops a lower-case known ticker the reader never mentioned', () => {
    const visitor = readerSymbols({ conversation: [{ role: 'user', content: 'hello' }] });
    expect(parseChatReply('Ok.\nFOLLOW_UPS: what about amd? || What does RSI mean?', false, visitor).suggestions).toEqual(['What does RSI mean?']);
  });

  it('leaves an answer with no marker untouched', () => {
    const out = parseChatReply('Just an answer.', false);
    expect(out).toEqual({ answer: 'Just an answer.', suggestions: [], action: null });
  });
  it('gives an empty answer, never the raw marker line, when the reply was only follow-ups (walk of 0.542.1)', () => {
    const chips = "FOLLOW_UPS: What does AMD's current score show? || Are there catalysts for AMD?";
    for (const text of [chips, `ACTION: add_watchlist || AMD\n${chips}`, `**FOLLOW_UPS:** What is AMD's score?`]) {
      const out = parseChatReply(text, true);
      expect(out.answer).toBe('');
      expect(out.suggestions.length).toBeGreaterThan(0);
    }
    expect(parseChatReply(`ACTION: add_watchlist || AMD\n${chips}`, true).action).toEqual({ type: 'add_watchlist', symbol: 'AMD' });
  });
});
