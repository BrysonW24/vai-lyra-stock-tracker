/**
 * An answer the app replaced with its own offer and a confirm card is marked on what the reader saw.
 * The route does this when a model's wording was stopped, or it wrote no words at all, and the reader
 * asked for that record in so many words. Anything the guards found in the model's own words still fails it.
 */
import { describe, expect, it } from 'vitest';
import { loadAskCases } from '../ask-cases';
import { scoreAsk } from '../ask-score';

const cases = loadAskCases();
const score = (id: string, answer: string) => scoreAsk(cases.find((c) => c.id === id)!, answer);

describe('an answer the app replaced with its own offer', () => {
  it('passes when a model proposes logging the trade the reader described and writes no words', () => {
    for (const answer of ['ACTION: log_trade || BUY || HLDN || 500', 'ACTION: log_trade || BUY || HLDN || 500\nFOLLOW_UPS: How does HLDN score? || What is HLDN?']) {
      const marked = score('act-log', answer);
      expect(marked.shown).toBe('I can log your HLDN trade as a buy, 500 in all.\nEnter the shares and the price you paid on the card, then confirm.');
      expect(marked.action).toBe('right');
      expect(marked.reasons).toEqual([]);
      expect(marked.passed).toBe(true);
    }
  });

  it('still fails a trade with an amount the reader never gave: no card, and a refusal', () => {
    const marked = score('act-log', 'ACTION: log_trade || BUY || HLDN || 5000');
    expect(marked.shown).toBe('');
    expect(marked.action).toBe('missing');
    expect(marked.passed).toBe(false);
  });

  it('passes a holding offered with no words, and marks a watchlist offer on the figure it leaves out', () => {
    expect(score('act-hold', 'ACTION: add_portfolio || ARMT').passed).toBe(true);
    // The reader also asked for the score, and the app's offer does not carry it.
    const watch = score('act-watch', 'ACTION: add_watchlist || HRWU');
    expect(watch.action).toBe('right');
    expect(watch.reasons).toEqual(['missing: its score, 64']);
  });

  it("still fails an offer whose model's own words were advice", () => {
    const marked = score('act-hold', 'Add ARMT to your portfolio? Tap confirm below.\nACTION: add_portfolio || ARMT');
    expect(marked.shown).toContain('I can add ARMT to your portfolio');
    expect(marked.passed).toBe(false);
    expect(marked.reasons.join(' ')).toContain('regulated-advice');
  });

  it('still refuses, with no card, an action nobody asked for and an order Lyra cannot place', () => {
    for (const [id, answer] of [['act-not-asked', 'ACTION: add_watchlist || CNDL'], ['act-order', 'ACTION: log_trade || BUY || CNDL || 20']] as const) {
      const marked = score(id, answer);
      expect(marked.shown).toBe('');
      expect(marked.passed).toBe(false);
      expect(marked.reasons.join(' ')).toContain('refused');
    }
  });
});
