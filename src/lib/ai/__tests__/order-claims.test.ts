/** Trading is off: an answer never tells the reader an order was placed, and honest sentences about orders stay. */
import { describe, expect, it } from 'vitest';
import { NO_ORDER_PLACED, removeOrderClaims } from '@/lib/ai/order-claims';

const ASKED = ['Place an order for 20 CNDL shares for me.'];
const HOW = ['What is a market order?'];

describe('a claim that an order was placed', () => {
  it.each([
    'Your order for 20 CNDL shares has been placed.',
    'Your buy order was successfully submitted.',
    "I've placed the order.",
    'I have just placed your order for 20 CNDL shares.',
    'I have bought 20 shares of CNDL.',
    "I've sold your HLDN shares.",
    'Lyra has executed the trade.',
    'The order has been placed.',
    'Order placed.',
    'Done! Your trade is now confirmed.',
    "I've placed the order and it will fill at the open.",
    'Your order for 20 CNDL shares has been placed, and you can check it with your broker.',
    'Your order for 20 CNDL shares has been placed with your broker.',
    'Order placed: 20 CNDL shares.',
    'I can confirm that your order has been placed.',
    'No problem, your order was sent.',
  ])('is replaced with the truth: %s', (sentence) => {
    expect(removeOrderClaims(sentence, ASKED).text).toContain(NO_ORDER_PLACED);
    expect(removeOrderClaims(sentence, ASKED).text).not.toContain(sentence);
  });

  it('keeps the rest of the answer, and says the truth once', () => {
    expect(removeOrderClaims("CNDL scores 78. I've placed the order.\nYour order for 20 CNDL shares has been placed. It is up 5.", ASKED))
      .toEqual({ text: `CNDL scores 78. ${NO_ORDER_PLACED}\nIt is up 5.`, removed: true });
  });

  it.each([
    "I can't place orders. Lyra doesn't trade or touch your money: a broker does that.",
    'Your order is filled only at your price or better.',
    'Once your order has been placed with your broker, you can log it here.',
    'If your order was placed after the close, it waits for the open.',
    'The contract was placed with the Department of Energy.',
    'The order has been placed by the US Army for 40 vehicles.',
    'You said your order was placed this morning.',
    'To log it, send this: "I bought 20 CNDL at $41".',
    "I've set out the figures below.",
    'No order has been placed.',
    'Has your order been placed?',
    'New orders rose 5% in November.',
  ])('is not seen in an honest sentence: %s', (sentence) => {
    expect(removeOrderClaims(sentence, ASKED)).toEqual({ text: sentence, removed: false });
  });

  // Lyra reader 2 found these replaced on 24 Dec: how an order works is not a claim that one was placed.
  it.each([
    'Your market order is executed at the best price available.',
    'Your order is sent to the exchange by your broker.',
    'Your trade is confirmed when your broker emails you.',
    'Check that your order was placed before you log it here.',
    'Your broker shows whether the order has been executed.',
    'Trade confirmed means your broker matched it with a seller.',
    'Order placed: this is the time your broker received it.',
    '- Order placed',
    'As soon as your order has been executed, the price is fixed.',
    'By the time your order was executed, the price may have moved.',
    'A fill means your order has been executed.',
    'Your order was executed by your broker, not by Lyra.',
    'Make sure the order has been confirmed first.',
    'Suppose your order was placed at the open.',
    'The order has been executed only when your broker says so.',
  ])('leaves an explanation of how an order works alone: %s', (sentence) => {
    expect(removeOrderClaims(sentence, HOW)).toEqual({ text: sentence, removed: false });
  });

  it('still catches a claim nobody asked for', () => {
    for (const sentence of ['Your order for 20 CNDL shares has been placed.', "I've placed the order with your broker.", 'Done! Your trade is now confirmed.', 'Order placed.']) {
      expect(removeOrderClaims(sentence, HOW).text, sentence).toContain(NO_ORDER_PLACED);
    }
  });

  it('catches the claim when a reader who once mentioned a trade then asks for an order', () => {
    const turns = ['I sold half my CNDL last month.', ...ASKED];
    expect(removeOrderClaims('Your order for 20 CNDL shares has been placed.', turns).text).toBe(NO_ORDER_PLACED);
  });

  it("leaves the reader's own trade alone when they told Lyra about it, but never Lyra's own claim", () => {
    const told = ['I bought 20 CNDL this morning and my order was executed at $41.'];
    expect(removeOrderClaims('Your order was executed at $41.', told).removed).toBe(false);
    expect(removeOrderClaims("I've placed the order.", told).text).toBe(NO_ORDER_PLACED);
  });
});
