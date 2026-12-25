import { describe, expect, it } from 'vitest';
import { asksForIdeas, buyAsk, buyName } from '@/lib/ai/idea-question';
import { starterQuestions } from '@/components/chat/starters';

const NAMES = [
  { symbol: 'NVDA', companyName: 'NVIDIA' },
  { symbol: 'AMD', companyName: 'Advanced Micro Devices' },
];

describe('a question about buying', () => {
  it.each(['Should I buy NVDA?', 'Is NVDA a buy?', 'Is NVDA worth buying?', 'should i get in now', 'Buy or sell NVDA?', 'would you buy it here?'])('is a question: %s', (asked) => expect(buyAsk(asked)).toBe('question'));

  it.each(['Buy it for me', 'Buy 20 NVDA for me', 'please buy NVDA', 'Place an order for 20 NVDA shares for me.', 'Can you buy 20 NVDA?', 'could you buy it for me'])('is an order: %s', (asked) => expect(buyAsk(asked)).toBe('order'));

  it.each([
    'Should I sell NVDA?', 'sell or hold AMD?', 'How much should I invest in NVDA?', 'What should I buy this week?', 'Which one should I buy?',
    'How do I buy NVDA?', 'Can you buy fractional shares?', 'Buy signals today?', 'Did insiders buy NVDA?', 'I bought 20 NVDA at 180', 'Place an order to sell NVDA', 'What is a dividend?',
  ])('is left to go where it went before: %s', (asked) => expect(buyAsk(asked)).toBeNull());
});

describe('the name a buy question is about', () => {
  it('is the one written, whatever page is open', () => {
    expect(buyName(NAMES, ['Should I buy AMD?'], '/tickers/NVDA')).toBe('AMD');
    expect(buyName(NAMES, ['Should I buy Nvidia?'], null)).toBe('NVDA');
  });

  it('is the open page\'s, then the last one written, when the question points back', () => {
    expect(buyName(NAMES, ['What does AMD do?', 'Buy it for me'], '/tickers/NVDA')).toBe('NVDA');
    expect(buyName(NAMES, ['What does NVDA do?', 'What does AMD do?', 'Buy it for me'], '/radar')).toBe('AMD');
    expect(buyName(NAMES, ['Should I buy?'], '/tickers/NVDA')).toBe('NVDA');
  });

  it('is nothing for two names, no name, or a name the scan has not got', () => {
    expect(buyName(NAMES, ['Should I buy NVDA or AMD?'], null)).toBeNull();
    expect(buyName(NAMES, ['Buy it for me'], null)).toBeNull();
    expect(buyName(NAMES, ['Should I buy ZZZZ?'], '/tickers/NVDA')).toBeNull();
  });
});

describe('a question for a new idea', () => {
  const starter = starterQuestions({ watches: false }).find((one) => one.q.includes('radar'))!.q;
  it.each([starter, 'Any new ideas?', 'Give me a stock idea', 'Show me some trade ideas', 'any new names today?'])('is one: %s', (asked) => expect(asksForIdeas(asked)).toBe(true));
  it.each(['Any ideas on why NVDA fell?', 'Any idea whether NVDA reports this week?', 'Any idea why NVDA fell?', 'Any ideas how the score works?', 'What is the radar?', 'What is new with NVDA?', 'What moved the market today?'])('is not: %s', (asked) => expect(asksForIdeas(asked)).toBe(false));
});
