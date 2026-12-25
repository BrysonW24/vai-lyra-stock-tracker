/**
 * The chat's reply when no model can write an answer, against the "Cannot write an answer" frame of the 21 Dec
 * mock. These read the message a friend gets: its lines, the day each figure is for, and which of the four
 * true reasons it gives.
 */
import { describe, expect, it } from 'vitest';
import { aiFailureMessage } from '@/lib/ai/failures';
import { figuresCard, MAX_FIGURE_ROWS } from '@/lib/circle/figures-card';
import type { InstrumentMove } from '@/lib/world/compute';

function move(overrides: Partial<InstrumentMove> & Pick<InstrumentMove, 'symbol' | 'label'>): InstrumentMove {
  return {
    region: 'asia',
    market: 'Korea',
    kind: 'stock',
    tech: false,
    smallCap: false,
    last: 100,
    session: '2026-12-15',
    priorSession: '2026-12-14',
    trading: false,
    unit: 'percent',
    change1d: -1,
    change5d: -2,
    change20d: null,
    fromHigh: null,
    ...overrides,
  } as InstrumentMove;
}

const KOSPI = move({ symbol: '^KS11', label: 'KOSPI', kind: 'index', change1d: -1.1 });
const SAMSUNG = move({ symbol: '005930.KS', label: 'Samsung Electronics', change1d: -2.2 });
const lines = (html: string) => html.split('\n');

describe('the reply when no answer can be written', () => {
  it('is the mock: what happened, a row a name, when to ask again, the day and the research line', () => {
    const card = figuresCard([KOSPI, SAMSUNG], 'busy');
    const [head, gap, korea, samsung, again, foot, ...rest] = lines(card.html);
    expect(head).toBe("<b>I can't write an answer just now</b>");
    expect(gap).toBe('');
    expect(korea).toBe('🔻 <b>Korea (KOSPI) -1.1%</b> on the day');
    expect(samsung).toBe('🔻 <b>Samsung Electronics</b> (chips) -2.2% on the day');
    expect(again).toBe('Ask again in a few minutes.');
    expect(foot).toMatch(/^<i>Tue,? 15 Dec close · Research, not advice\.<\/i>$/);
    expect(rest).toEqual([]);
    expect(card.askAgain).toBe(true);
  });

  it("says the day's answers are used up, and when they come back, never to ask again in minutes", () => {
    const card = figuresCard([KOSPI], 'used_up');
    expect(lines(card.html)[0]).toBe("<b>Today's free answers are used up for everyone</b>");
    expect(card.html).toContain('\nThey come back at 11am Sydney (10am in winter).\n');
    expect(card.html).not.toContain('few minutes');
    expect(card.askAgain).toBe(false);
  });

  it('covers both, in the words the app uses, when it cannot tell which it is', () => {
    const card = figuresCard([KOSPI], 'unsure');
    const [head, , korea, when] = lines(card.html);
    expect(head).toBe("<b>Lyra's free answers are busy or used up for the moment</b>");
    expect(korea).toBe('🔻 <b>Korea (KOSPI) -1.1%</b> on the day');
    expect(when).toBe('Try again in a few minutes - the daily allowance resets at 11am Sydney time (10am in winter).');
    expect(aiFailureMessage('free_pool_exhausted')).toContain(when);
    expect(card.askAgain).toBe(true);
  });

  it('says the free AI is not switched on, and offers no second try', () => {
    const card = figuresCard([KOSPI], 'off');
    expect(lines(card.html)[0]).toBe("<b>I can't write answers yet</b>");
    expect(card.html).toContain("\nLyra's free AI isn't switched on yet.\n");
    expect(card.html).not.toContain('few minutes');
    expect(card.askAgain).toBe(false);
  });

  it('gives a company its name, its code and what it does, and marks a rise', () => {
    const card = figuresCard([move({ symbol: 'NVDA', label: 'NVDA', market: 'US', region: 'us', change1d: 4.4 })], 'busy');
    expect(lines(card.html)[2]).toBe('🔺 <b>Nvidia</b> (NVDA, AI chips) +4.4% on the day');
  });

  it('keeps the code alone for a name Lyra has no words for', () => {
    const card = figuresCard([move({ symbol: 'ZZZZ', label: 'ZZZZ', market: 'US', region: 'us', change1d: 1.2 })], 'busy');
    expect(lines(card.html)[2]).toBe('🔺 <b>ZZZZ</b> +1.2% on the day');
  });

  it('does not mark a change that prints as zero', () => {
    const card = figuresCard([move({ symbol: '^KS11', label: 'KOSPI', kind: 'index', change1d: 0.04 })], 'busy');
    expect(lines(card.html)[2]).toBe('<b>Korea (KOSPI) +0.0%</b> on the day');
  });

  it('says its own day on a row that is not for the day the others are', () => {
    const us = move({ symbol: '^GSPC', label: 'S&P 500', kind: 'index', market: 'US', region: 'us', session: '2026-12-14', priorSession: '2026-12-11', change1d: 0.8 });
    const card = figuresCard([KOSPI, SAMSUNG, us], 'busy');
    expect(lines(card.html)[4]).toMatch(/^🔺 <b>US \(S&amp;P 500\) \+0\.8%<\/b> on the day · Mon,? 14 Dec$/);
    expect(card.html).toMatch(/<i>Tue,? 15 Dec close · Research, not advice\.<\/i>$/);
  });

  it('says a market is still trading, and calls no day a close when every row is', () => {
    const open = move({ symbol: '^KS11', label: 'KOSPI', kind: 'index', change1d: -0.6, trading: true });
    const card = figuresCard([open], 'busy');
    expect(lines(card.html)[2]).toBe('🔻 <b>Korea (KOSPI) -0.6%</b> on the day, still trading');
    expect(lines(card.html).at(-1)).toBe('<i>Research, not advice.</i>');
  });

  it('measures a yield in points', () => {
    const card = figuresCard([move({ symbol: '^TNX', label: 'US 10-year yield', kind: 'rate', market: 'US', region: 'macro', unit: 'points', change1d: 0.03 })], 'busy');
    expect(lines(card.html)[2]).toBe('🔺 <b>US 10-year yield +0.03 pts</b> on the day');
  });

  it('points to /world when there is no figure to give', () => {
    const none = figuresCard([], 'busy');
    expect(lines(none.html)).toEqual(["<b>I can't write an answer just now</b>", '', '/world shows every market right now.', 'Ask again in a few minutes.', '<i>Research, not advice.</i>']);
    const unread = figuresCard([move({ symbol: '^KS11', label: 'KOSPI', kind: 'index', change1d: null })], 'used_up');
    expect(lines(unread.html)[2]).toBe('/world shows every market right now.');
  });

  it('gives a name one row, and no more rows than fit a short message', () => {
    const many = Array.from({ length: 9 }, (_, i) => move({ symbol: `AA${String.fromCharCode(65 + i)}`, label: `Name ${i}`, change1d: i + 1 }));
    const card = figuresCard([KOSPI, KOSPI, ...many], 'busy');
    const rows = lines(card.html).filter((line) => line.startsWith('🔺') || line.startsWith('🔻'));
    expect(rows).toHaveLength(MAX_FIGURE_ROWS);
    expect(rows.filter((line) => line.includes('KOSPI'))).toHaveLength(1);
  });

  it('keeps the same words without markup for the chat record', () => {
    const us = move({ symbol: '^GSPC', label: 'S&P 500', kind: 'index', market: 'US', region: 'us', change1d: 0.8 });
    const card = figuresCard([us], 'busy');
    expect(card.text).not.toMatch(/<|>|&amp;/);
    expect(card.text.split('\n')[0]).toBe("I can't write an answer just now");
    expect(card.text).toContain('🔺 US (S&P 500) +0.8% on the day');
    expect(card.text).toContain('Research, not advice.');
  });
});
