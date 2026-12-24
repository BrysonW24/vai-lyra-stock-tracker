import { describe, expect, it } from 'vitest';
import { groundedNumberTokens, guardProse, numeralsIn, stripFabricatedSentences } from '../prose';
import { assertNoFabricatedNumbers } from '../schema';

const GROUNDING = [
  'CONTEXT: NVDA score 82/100, RSI 41.3, price 131.20, 60-period low 120.10.',
  'User: I bought NVDA at 118.',
];

describe('numeralsIn', () => {
  it('extracts integers, decimals, and thousands-separated numerals', () => {
    expect(numeralsIn('score 82 price 1,240.50 and 41.3')).toEqual(['82', '1,240.50', '41.3']);
  });
});

describe('groundedNumberTokens (unit-aware allow-set, audit V5)', () => {
  it('emits the bare value AND the unit-qualified token for %, x, and $', () => {
    // Tokens are raw (commas preserved); normalisation to a canonical numeric form happens at
    // comparison time inside assertNoFabricatedNumbers, so grounding and output tokens still match.
    expect(groundedNumberTokens('weight 12% vol 1.5x value $1,640.00')).toEqual([
      '12',
      '12%',
      '1.5',
      '1.5x',
      '1,640.00',
      '$1,640.00',
    ]);
  });

  it('emits only the bare value for a plain number (a score never licenses a percent)', () => {
    expect(groundedNumberTokens('score 82/100')).toEqual(['82', '100']);
  });
});

describe('assertNoFabricatedNumbers unit-awareness (audit V5)', () => {
  it('flags a fabricated percent that only collides with a bare score', () => {
    // Grounding has the score 82 but no 82% figure; "up 82%" must NOT be licensed by the bare 82.
    const allowed = groundedNumberTokens('NVDA score 82, weight 12%');
    const check = assertNoFabricatedNumbers('NVDA is up 82% this year', allowed);
    expect(check.ok).toBe(false);
    expect(check.fabricated).toContain('82%');
  });

  it('passes a percent that is genuinely grounded with its unit', () => {
    const allowed = groundedNumberTokens('NVDA score 82, weight 12%');
    expect(assertNoFabricatedNumbers('its weight is 12%', allowed).ok).toBe(true);
  });

  it('passes a grounded x multiple and flags an ungrounded one', () => {
    const allowed = groundedNumberTokens('vol 1.5x');
    expect(assertNoFabricatedNumbers('volume is 1.5x average', allowed).ok).toBe(true);
    expect(assertNoFabricatedNumbers('volume is 3x average', allowed).fabricated).toContain('3x');
  });

  it('still grounds bare restated numbers (no over-stripping of plain figures)', () => {
    const allowed = groundedNumberTokens('score 82, RSI 41.3');
    expect(assertNoFabricatedNumbers('the score is 82 with RSI 41.3', allowed).ok).toBe(true);
  });

  it('falls back to value-based when the grounding carries no unit tokens (bare-only callers)', () => {
    // A legacy/bare-only allow-set (e.g. genui metrics) must not start flagging legitimate percents.
    expect(assertNoFabricatedNumbers('up 82%', ['82']).ok).toBe(true);
  });
});

describe('guardProse unit-aware grounding (audit V5)', () => {
  it('strips a fabricated return claim that reuses a bare score as a percent', () => {
    // Realistic chat grounding carries percentages (macro / portfolio weight), so unit-strict mode
    // applies: the bare score 82 no longer licenses a fabricated "up 82%" return claim.
    const grounding = [...GROUNDING, 'MACRO: S&P500 +0.4%, portfolio weight 12%.'];
    const result = guardProse('NVDA scores 82/100. It is up 82% this year.', grounding);
    expect(result.text).toContain('82/100');
    expect(result.text).not.toContain('up 82%');
    expect(result.strippedFigures).toContain('82%');
  });
});

describe('a number with a unit word is held to the number and the unit', () => {
  const AWARD = 'USAspending, 2026-12-15: Department of Energy contract for US$38,000,000 (US$38 million). RSI 41.3, 12% of the book.';
  const check = (evidence: string, answer: string) => assertNoFabricatedNumbers(answer, groundedNumberTokens(evidence));

  it.each([
    '$38 million', '$38.0 million', 'US$38 million', 'US$38,000,000', '$38M', '$38m', '$38 m', '$38mn', '$38-million', '**$38** million', '38 million dollars',
    // As gpt-oss writes them: a narrow space, and a hyphen that does not break.
    '$38\u202fmillion', '38\u2011million',
  ])('keeps the award said as %s', (said) => {
    expect(check(AWARD, `The award is worth ${said}.`)).toEqual({ ok: true, fabricated: [] });
  });

  it.each([
    '$38 billion', 'US$38 billion', '$38B', '$38bn', '$38 b', '$38 thousand', '$38k', '$38 trillion', '$38-billion', '**$38** billion', '38 billion dollars', '$38\u202fbillion', '38\u2011billion',
    // The number is in the evidence as something else.
    '41.3 million', '$12 million',
  ])('cuts the award said as %s', (said) => {
    expect(check(AWARD, `The award is worth ${said}.`).ok).toBe(false);
  });

  it('cuts the sentence, says which figure, and keeps the rest', () => {
    const result = guardProse('The award is worth $38 billion. It was signed on 2026-12-15.', [AWARD]);
    expect(result.ok).toBe(true);
    expect(result.text).toBe('It was signed on 2026-12-15.');
    expect(result.strippedFigures).toEqual(['$38 billion']);
  });

  it.each([
    ['Market value $3.4B, growing 22%.', 'It is worth $3.4 billion.'],
    ['Market value $3.4 billion, growing 22%.', 'It is worth 3.4bn.'],
    ['Volume 12.5M against 10.1M, 1.2x.', 'Volume was 12.5 million.'],
    ['1.1 million users, up 4%.', 'It has 1.1 million users.'],
    // A range writes the word once.
    ['A budget of $330-350 million, up 4%.', 'Between $330 million and $350 million.'],
    ['Between 330 and 350 million, up 4%.', 'At least 330 million.'],
    ['A budget of $330\u2013$350 million, up 4%.', 'About $330 million.'],
    // Names and times that look like a unit.
    ['Filed a 10-K on 6 Nov, revenue $58 million.', 'Its 10K shows revenue of $58 million.'],
    ['Sold under a 10b5-1 plan, 4% of the holding.', 'The sale was under a 10b5-1 plan.'],
    ['Read 30 minutes ago, up 4%.', 'Read 30m ago.'],
    ['A 401(k) plan holds 4%.', 'A 401k holds it.'],
    ['3M Company (MMM), up 4%.', '3M is up 4%.'],
  ])('from "%s" keeps "%s"', (evidence, answer) => {
    expect(check(evidence, answer)).toEqual({ ok: true, fabricated: [] });
  });

  it.each([
    ['Market value $3.4B, growing 22%.', 'It is worth $3.4 million.'],
    ['Volume 12.5M against 10.1M, 1.2x.', 'Volume was 12.5 billion.'],
    ['A budget of $330-350 million, up 4%.', 'About $330 billion.'],
    ['score 82/100, up 4%', 'It is worth 82 million.'],
    ['An order of \u20ac38 million, up 4%.', 'An order of \u20ac38bn.'],
  ])('from "%s" cuts "%s"', (evidence, answer) => {
    expect(check(evidence, answer).ok).toBe(false);
  });

  it('never keeps what the check on the number alone would cut', () => {
    // The same amount written another way is still a number the evidence does not hold, as before this rule.
    expect(check('A contract for US$38,000,000, 4% of revenue.', 'Worth $38 million.').ok).toBe(false);
    expect(check('A contract for US$38 million, 4% of revenue.', 'Worth US$38,000,000.').ok).toBe(false);
    expect(check('Worth $1.2 billion, up 4%.', 'Worth $1,200 million.').ok).toBe(false);
  });
});

describe('stripFabricatedSentences', () => {
  it('keeps grounded sentences and drops fabricated-digit sentences', () => {
    const text = 'NVDA scores 82/100 with RSI 41.3. The P/E ratio is 74.5 which is rich.';
    const result = stripFabricatedSentences(text, numeralsIn(GROUNDING.join('\n')));
    expect(result.text).toContain('82/100');
    expect(result.text).not.toContain('74.5');
    expect(result.fabricated).toContain('74.5');
  });

  it('drops spelled-out magnitude claims the digit guard cannot see', () => {
    const text = 'NVDA scores 82/100. It could easily double from here. RSI sits at 41.3.';
    const result = stripFabricatedSentences(text, numeralsIn(GROUNDING.join('\n')));
    expect(result.text).not.toContain('double');
    expect(result.text).toContain('RSI sits at 41.3');
    expect(result.fabricated.length).toBeGreaterThan(0);
  });
});

describe('guardProse - the chat/brief output gate', () => {
  it('passes a fully grounded answer through unchanged', () => {
    const answer = 'NVDA scores 82/100 - the RSI of 41.3 sits inside the reset band, with price 131.20 near the 120.10 low.';
    const result = guardProse(answer, GROUNDING);
    expect(result.ok).toBe(true);
    expect(result.text).toBe(answer);
    expect(result.strippedFigures).toEqual([]);
  });

  it('lets the model echo a number the USER supplied', () => {
    const result = guardProse('From your 118 entry, price 131.20 means the position is up.', GROUNDING);
    expect(result.ok).toBe(true);
  });

  it('repairs fabrication by stripping the sentence, not the whole answer', () => {
    const answer = 'NVDA scores 82/100. Its market cap is 3.2 trillion dollars. The RSI of 41.3 is in the reset band.';
    const result = guardProse(answer, GROUNDING);
    expect(result.ok).toBe(true);
    expect(result.text).not.toContain('3.2');
    expect(result.text).toContain('82/100');
    expect(result.strippedFigures).toContain('3.2');
  });

  it('blocks directive advice even when every number is grounded', () => {
    const result = guardProse('NVDA scores 82/100 - you should buy it now before it moves.', GROUNDING);
    expect(result.ok).toBe(false);
    expect(result.verdict.blockedReasons.join(' ')).toMatch(/advice|buy/i);
  });

  it('refuses when nothing survives the strip', () => {
    const result = guardProse('The market cap is 3.2 trillion at a P/E of 74.5.', GROUNDING);
    expect(result.ok).toBe(false);
    expect(result.text).toBe('');
  });
});
