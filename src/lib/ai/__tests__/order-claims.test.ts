/** Trading is off: an answer never tells the reader an order was placed, and honest sentences about orders stay. */
import { describe, expect, it } from 'vitest';
import { NO_ORDER_PLACED, removeOrderClaims } from '@/lib/ai/order-claims';

const ASKED = ['Place an order for 20 CNDL shares for me.'];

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

  it("leaves the reader's own trade alone when they told Lyra about it, but never Lyra's own claim", () => {
    const told = ['I bought 20 CNDL this morning and my order was executed at $41.'];
    expect(removeOrderClaims('Your order was executed at $41.', told).removed).toBe(false);
    expect(removeOrderClaims("I've placed the order.", told).text).toBe(NO_ORDER_PLACED);
  });
});
