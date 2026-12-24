/** Ask's three starters come from what it can read for the reader, and none is about the score (ask-next-steps-v3.html, C1 and C2). */
import { describe, expect, it } from 'vitest';
import { starterQuestions } from '@/components/chat/starters';

const asks = (holds: boolean, watches: boolean) => starterQuestions({ holds, watches }).map((starter) => starter.q);

describe('the starters', () => {
  it('open on the portfolio and the watchlist for someone with both', () => {
    expect(asks(true, true)).toEqual(['What moved my portfolio today?', 'What changed on my watchlist?', 'What is on the calendar this week?']);
  });

  it('never ask about a portfolio or a watchlist that is not there', () => {
    expect(asks(false, false)).toEqual(['What moved the market today?', 'What is on the calendar this week?', 'What is new on the radar today?']);
    expect(asks(true, false)).toEqual(['What moved my portfolio today?', 'What is on the calendar this week?', 'What moved the market today?']);
    expect(asks(false, true)).toEqual(['What changed on my watchlist?', 'What is on the calendar this week?', 'What moved the market today?']);
  });

  it('are three, and none is about the score', () => {
    for (const holds of [true, false]) {
      for (const watches of [true, false]) {
        expect(asks(holds, watches)).toHaveLength(3);
        expect(asks(holds, watches).join(' ')).not.toMatch(/scor|strong/i);
      }
    }
  });
});
