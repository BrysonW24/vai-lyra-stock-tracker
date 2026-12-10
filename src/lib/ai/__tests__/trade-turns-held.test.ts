import { describe, expect, it } from 'vitest';
import { withoutTradeTurns } from '../trade-turns';

describe('withoutTradeTurns knows the reader\'s own tickers', () => {
  const turns = [
    { role: 'user' as const, content: 'bought $500 of zzzz' },
    { role: 'assistant' as const, content: 'I can log a $500 buy in ZZZZ.' },
    { role: 'user' as const, content: 'what is the score?' },
  ];
  it('drops a lower-case held name\'s trade turns (otherwise they would reach the model)', () => {
    expect(withoutTradeTurns(turns, 'Australia/Sydney', ['ZZZZ']).map((t) => t.content)).toEqual(['what is the score?']);
  });
  it('without it the sentence is not a trade (lower-case, unknown) and stays', () => {
    expect(withoutTradeTurns(turns, 'Australia/Sydney')).toHaveLength(3);
  });
});
