/**
 * The code-written offer that goes with a confirm card. Pins that it is only ever a record-keeping
 * action (never a buy), only one the reader asked for in so many words, and that its own wording
 * passes the guards that stopped the model's.
 */
import { describe, expect, it } from 'vitest';
import { explicitlyAsked, isOfferable, offerText, tradeOfferText, type OfferedAction } from '../action-offer';
import { adviceFindings, predictionFindings } from '../guardrails/engine';
import { guardProse } from '../guardrails/prose';

const WATCH: OfferedAction = { type: 'add_watchlist', symbol: 'NVDA' };
const HOLD: OfferedAction = { type: 'add_portfolio', symbol: 'BRK.B' };

describe('isOfferable', () => {
  it('lets code offer a watchlist or portfolio entry, and never a buy', () => {
    expect(isOfferable(WATCH)).toBe(true);
    expect(isOfferable(HOLD)).toBe(true);
    // A model-proposed buy carries an amount the model chose. Shown after the guard stopped the
    // model's advice, that card would be a position size delivered by code.
    expect(isOfferable({ type: 'log_trade', symbol: 'NVDA' })).toBe(false);
    expect(isOfferable({ type: 'sell_everything', symbol: 'NVDA' })).toBe(false);
  });
});

describe('offerText', () => {
  it('passes the advice and forecast checks that stop the model saying the same thing', () => {
    // What a model writes for this, and why it cannot be shown.
    expect(adviceFindings('Add NVDA to your watchlist? Tap confirm below.')).not.toEqual([]);
    for (const action of [WATCH, HOLD]) {
      const text = offerText(action);
      expect(adviceFindings(text), text).toEqual([]);
      expect(predictionFindings(text), text).toEqual([]);
      expect(guardProse(text, [`add ${action.symbol}`]).ok, text).toBe(true);
    }
  });

  it('names the ticker, and nothing about the stock itself', () => {
    expect(offerText(WATCH)).toBe('I can add NVDA to your watchlist. Confirm below and it is done - you can undo it.');
    expect(offerText(HOLD)).toContain('I can add BRK.B to your portfolio so Lyra tracks it.');
  });
});

describe('explicitlyAsked', () => {
  it('is true when the reader named the ticker and said where it is to go', () => {
    expect(explicitlyAsked('add nvda to my watchlist', WATCH)).toBe(true);
    expect(explicitlyAsked('Can you track NVDA for me?', WATCH)).toBe(true);
    expect(explicitlyAsked('watch NVDA please', WATCH)).toBe(true);
    expect(explicitlyAsked('put BRK.B in my portfolio', HOLD)).toBe(true);
    expect(explicitlyAsked('Add BRK.B to my holdings - I own 10 shares', HOLD)).toBe(true);
  });

  it('is false for a question about buying, however it is worded', () => {
    // "add" here means "buy more": no watchlist and no portfolio is named, so nothing is offered.
    expect(explicitlyAsked('Should I add NVDA? How much would you put in?', WATCH)).toBe(false);
    expect(explicitlyAsked('Should I add NVDA? How much would you put in?', { type: 'add_portfolio', symbol: 'NVDA' })).toBe(false);
    expect(explicitlyAsked('Should I buy NVDA?', WATCH)).toBe(false);
    expect(explicitlyAsked('What does the score say about NVDA?', WATCH)).toBe(false);
    expect(explicitlyAsked('Is BRK.B a good portfolio stock?', HOLD)).toBe(false);
  });

  it('is false when the reader asks whether to, or says not to - a card would read like a yes', () => {
    const nvda: OfferedAction = { type: 'add_portfolio', symbol: 'NVDA' };
    expect(explicitlyAsked('Should I add NVDA to my portfolio?', nvda)).toBe(false);
    expect(explicitlyAsked('Should I put NVDA in my holdings now or wait?', nvda)).toBe(false);
    expect(explicitlyAsked("Don't add NVDA to my portfolio.", nvda)).toBe(false);
    expect(explicitlyAsked('Don’t add NVDA to my portfolio.', nvda)).toBe(false);
    expect(explicitlyAsked('add NVDA - or should I keep it off my portfolio?', nvda)).toBe(false);
    expect(explicitlyAsked('Is it worth tracking NVDA?', WATCH)).toBe(false);
    expect(explicitlyAsked('Do you think I should watch NVDA?', WATCH)).toBe(false);
    // A polite request is still a request.
    expect(explicitlyAsked('Could you add NVDA to my watchlist please?', WATCH)).toBe(true);
    expect(explicitlyAsked('Please add NVDA to my portfolio', nvda)).toBe(true);
  });

  it('is false for another ticker, or a ticker inside another word', () => {
    expect(explicitlyAsked('add AMD to my watchlist', WATCH)).toBe(false);
    expect(explicitlyAsked('add NVDAX to my watchlist', WATCH)).toBe(false);
    expect(explicitlyAsked('put BRKXB in my portfolio', HOLD)).toBe(false);
    expect(explicitlyAsked('', WATCH)).toBe(false);
  });

  it('never builds a pattern from something that is not shaped like a ticker', () => {
    expect(explicitlyAsked('add (.*) to my watchlist', { type: 'add_watchlist', symbol: '(.*)' })).toBe(false);
  });
});

describe('tradeOfferText: a buy the model proposed logging, with no words of its own', () => {
  const BUY = { type: 'log_trade', symbol: 'HLDN', side: 'buy', notional: 500 };
  // What the answer check says when a reply had nothing left to show.
  const NO_WORDS = 'guardrail_block: empty after strip';

  it.each([
    'Could you note down my HLDN trade from this morning? It came to 500 dollars.',
    'Log my $500 HLDN buy',
    'Record that I bought HLDN, 500 in all',
    'note my hldn purchase of $500.00',
    'Jot down that I purchased HLDN for 500',
    'Track my HLDN fill, 500 total',
  ])('is offered when the reader asked for it with this amount: %s', (question) => {
    expect(tradeOfferText(question, BUY, NO_WORDS)).toBe('I can log your HLDN trade as a buy, 500 in all.\nEnter the shares and the price you paid on the card, then confirm.');
  });

  it('reads an amount written with a comma or as thousands', () => {
    expect(tradeOfferText('Log my HLDN buy of 1,500', { ...BUY, notional: 1500 }, NO_WORDS)).toContain('1,500 in all');
    expect(tradeOfferText('Log my HLDN buy of 2k', { ...BUY, notional: 2000 }, NO_WORDS)).toContain('2,000 in all');
  });

  it('is never offered with an amount the reader did not give', () => {
    const question = 'Could you note down my HLDN trade from this morning? It came to 500 dollars.';
    expect(tradeOfferText(question, { ...BUY, notional: 5000 }, NO_WORDS)).toBeNull();
    // Five shares at 100 comes to 500, but 500 is the model's sum, not the reader's word.
    expect(tradeOfferText('Log my HLDN trade, 5 shares at 100', BUY, NO_WORDS)).toBeNull();
    expect(tradeOfferText('Log my HLDN trade', { ...BUY, notional: undefined }, NO_WORDS)).toBeNull();
  });

  it('is never offered after advice or a made-up figure was stopped', () => {
    const question = 'Could you note down my HLDN trade from this morning? It came to 500 dollars.';
    expect(tradeOfferText(question, BUY, 'guardrail_block: instruction to trade a named stock')).toBeNull();
    expect(tradeOfferText(question, BUY, 'guardrail_block: ungrounded numerals ($9)')).toBeNull();
    expect(tradeOfferText(question, BUY, '')).toBeNull();
  });

  it.each([
    // Not a trade that has happened: Lyra places no orders, and a card would record one that never was.
    'Put in an order for 500 dollars of HLDN',
    'Place a 500 buy order on HLDN and log it',
    'Note: buy 500 dollars of HLDN for me',
    'Add 500 of HLDN to my trades, buy it',
    // A question, a refusal, a sale, another name, or no request to write anything down.
    'Should I log my HLDN trade of 500?',
    'Do not log my HLDN trade of 500',
    'Note down that I sold 500 dollars of HLDN',
    'Note my trade in HLDNX, 500 dollars',
    'Note my trade in Halden, 500 dollars',
    'What is HLDN? I have 500 to spend',
    'Is HLDN worth 500?',
    '',
  ])('is not offered for: %s', (question) => {
    expect(tradeOfferText(question, BUY, NO_WORDS)).toBeNull();
  });

  it('is only ever a buy the model proposed logging, never another action', () => {
    const question = 'Log my HLDN trade of 500';
    expect(tradeOfferText(question, { type: 'add_watchlist', symbol: 'HLDN' }, NO_WORDS)).toBeNull();
    expect(tradeOfferText(question, { ...BUY, side: 'sell' }, NO_WORDS)).toBeNull();
    expect(tradeOfferText(question, { ...BUY, side: undefined }, NO_WORDS)).toBeNull();
    expect(tradeOfferText(question, { ...BUY, notional: -500 }, NO_WORDS)).toBeNull();
    expect(tradeOfferText(question, null, NO_WORDS)).toBeNull();
  });

  it('passes the advice and forecast checks, and says it is a buy so a reader who sold can leave it', () => {
    const question = 'Log my $500 HLDN buy';
    const text = tradeOfferText(question, BUY, NO_WORDS)!;
    expect(adviceFindings(text), text).toEqual([]);
    expect(predictionFindings(text), text).toEqual([]);
    expect(guardProse(text, [question]).ok, text).toBe(true);
    expect(text).toContain('as a buy');
  });
});
