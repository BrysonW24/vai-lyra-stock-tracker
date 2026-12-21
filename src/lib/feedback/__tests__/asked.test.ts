/** Only a reader who asks to send feedback about Lyra starts a public post, and it holds their words alone. */
import { describe, expect, it } from 'vitest';
import { askAgain, feedbackAsked } from '@/lib/feedback/asked';

describe('a request to send feedback', () => {
  it.each([
    ['Can you ask them to show the price before the market opens?', 'idea', 'Show the price before the market opens'],
    ['Hi Lyra, could you please ask the team to add a dark chart?', 'idea', 'Add a dark chart'],
    ['tell the developers the radar chart is blank.', 'bug', 'The radar chart is blank.'],
    ['Tell them that I love the morning guide', 'other', 'I love the morning guide'],
    ['Report a bug: the chart is blank.\nI tapped 1M.', 'bug', 'The chart is blank.\nI tapped 1M.'],
    ['I want to report a bug in the trade log', 'bug', 'In the trade log'],
    ['Please send feedback to the team that the text is small', 'other', 'The text is small'],
    ['Raise an issue on GitHub about the slow start', 'bug', 'The slow start'],
    ['Submit a feature request for premarket prices, please', 'idea', 'Premarket prices'],
    ['Feedback: Why is there no NZX? It matters to me.', 'other', 'Why is there no NZX? It matters to me.'],
    ['Feature request: export my trades', 'idea', 'Export my trades'],
    ['raise this for me: the ticker page jumps', 'other', 'The ticker page jumps'],
    ['Bug: iPhone cuts off the last row', 'bug', 'iPhone cuts off the last row'],
  ])('%s', (typed, type, message) => {
    expect(feedbackAsked(typed)).toEqual({ type, message });
  });

  it.each(['I want to send feedback', 'Can you report a bug?', 'Give feedback', 'Feedback:', 'Raise this for me'])('knows "%s" has no words yet', (typed) => {
    expect(feedbackAsked(typed)?.message).toBe('');
  });

  it('takes "raise this for me" to mean what the reader said just before', () => {
    expect(feedbackAsked('Raise this for me', 'The radar chart is blank')).toMatchObject({ message: 'The radar chart is blank' });
    expect(feedbackAsked('Can you post that on GitHub?', 'Can you ask them to add a dark chart?')).toEqual({ type: 'idea', message: 'Add a dark chart' });
  });

  it('reads back what "Change the words" puts in the box, unchanged', () => {
    for (const asked of [{ type: 'idea', message: 'Add a dark chart' }, { type: 'bug', message: 'About: the chart is blank' }, { type: 'other', message: 'Good.\n\nThanks for it' }] as const) {
      expect(feedbackAsked(askAgain(asked))).toEqual(asked);
    }
  });
});

describe('anything else is a question, and is answered', () => {
  it.each([
    'Give me feedback on my portfolio',
    'Can you give feedback on NVDA?',
    'Give me some ideas for my watchlist',
    'Idea: NVDA near its low, what do you think?',
    'What issue did Tesla report?',
    'Report on Apple earnings',
    'What did the team at Nvidia ask for?',
    'Log 10 shares of NVDA at $180',
    'Post-market prices for AMD',
    'Is there a problem with Boeing?',
    'post it',
    'Show me the biggest problem in my book',
    'Can you tell me the score?',
    'Why did Lyra say to raise my target?',
  ])('%s', (typed) => {
    expect(feedbackAsked(typed, 'The radar chart is blank')).toBeNull();
  });
});
