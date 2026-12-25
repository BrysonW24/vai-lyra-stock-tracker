/** Ask's three starters come from what it can read for the reader, and none is about the score (ask-next-steps-v3.html, C1 and C2). */
import { describe, expect, it } from 'vitest';
import { figureStarters, pageStarters, starterQuestions } from '@/components/chat/starters';
import { asksForIdeas } from '@/lib/ai/idea-question';
import { lookupPlan } from '@/lib/ai/small-company-lookups';

const asks = (watches: boolean) => starterQuestions({ watches }).map((starter) => starter.q);

describe('the starters', () => {
  it('open on the watchlist for someone who watches a name, and never ask about one that is not there', () => {
    expect(asks(true)).toEqual(['What changed on my watchlist?', 'What is on the calendar this week?', 'What moved the market today?']);
    expect(asks(false)).toEqual(['What moved the market today?', 'What is on the calendar this week?', 'What is new on the radar today?']);
  });

  it('never ask what moved the portfolio, which Ask is not given, and never about the score', () => {
    for (const watches of [true, false]) expect(asks(watches).join(' ')).not.toMatch(/portfolio|scor|strong/i);
  });
});

describe('the five on the Ask page', () => {
  const page = (watches: boolean) => pageStarters({ watches }).map((starter) => starter.q);

  it('open on small companies, then on what the reader follows, or on a word to learn', () => {
    expect(page(true)).toEqual(['What small companies stand out today?', 'What changed on my watchlist?', 'What is new on the radar today?', 'What moved the market today?', 'What is on the calendar this week?']);
    expect(page(false)).toEqual(['What small companies stand out today?', 'What moved the market today?', 'What is on the calendar this week?', 'What is new on the radar today?', 'What does RSI mean?']);
  });

  it('ask only what Lyra has something to answer from', () => {
    for (const watches of [true, false]) {
      expect(lookupPlan([page(watches)[0]!], null)!.topics).toContain('standouts');
      expect(page(watches).filter((q) => asksForIdeas(q))).toEqual(['What is new on the radar today?']);
      expect(page(watches).join(' ')).not.toMatch(/portfolio|score|\bwhy\b/i);
    }
  });
});

describe('what is left to ask once the free answers are spent', () => {
  it('is a named stock, and the holdings only of someone who holds', () => {
    expect(figureStarters({ symbol: 'MSFT', holds: true }).map((starter) => starter.q)).toEqual(['How is MSFT doing?', 'How are my holdings doing?']);
    expect(figureStarters({ symbol: 'MSFT', holds: false }).map((starter) => starter.q)).toEqual(['How is MSFT doing?']);
    expect(figureStarters({ symbol: null, holds: false })).toEqual([]);
  });
});
