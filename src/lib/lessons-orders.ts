import type { Lesson, Track } from '@/lib/lessons';
import { CFDS, FUTURES, SELLING_A_CALL } from '@/lib/lessons-more-instruments';

/**
 * Learn's track after "What you can own" (learn-lessons-new-instruments-v3.html, files 27 to 33; on screen each is
 * lesson 1 to 7 of its track): how an order behaves, and what a
 * short, an option, a margin loan and a leveraged fund are. Each says what the thing is and states its risk as a fact.
 * None suggests using one, and Lyra places no orders. Every figure is made up and every picture says so.
 *
 * The check questions, the "Lesson done" lines and the Try it rows are the plan's (learn-lessons-27-39-plan-v3.html).
 * Lyra's practice account buys whole shares and nothing else, so six of the seven Try it rows say plainly that there
 * is nothing to try this on, and open nothing.
 *
 * The pictures are sketches until the kit has a payoff line: lessons 29, 30 and 31 change to it then, with the same
 * figures. The sums: a short at $50 gains $50 at nought and loses $1 for each $1 above $50. A call and a put with a
 * $50 strike and $3 paid break even at $53 and $47. $20,000 down 30% is $14,000, the $10,000 loan is unchanged, so
 * $4,000 is left, down 60%. An index that goes up 10% and back to 100 three times leaves a 2x fund and an inverse
 * fund both near 95.
 */

/** A row that opens nothing, for the lessons Lyra has nowhere to try. */
const NOT_HELD = { says: "Lyra's practice account does not hold these" } as const;

/** Where a payoff's price sits across the sheet, for a scale from `low` to `high`. */
const across = (low: number, high: number) => (price: number) => Math.round((10 + ((price - low) / (high - low)) * 234) * 10) / 10;
const call = across(20, 80);
const short = across(0, 140);

const LESSONS: Lesson[] = [
  {
    id: 'order-types',
    title: 'Order types',
    minutes: 2,
    cards: [
      {
        kind: 'picture',
        picture: {
          kind: 'sketch',
          size: [254, 134],
          parts: [
            { line: '10,87.5 244,87.5', ink: 'quiet', dash: '4 4' },
            { line: '10,38 88,58.3 166,87.5 244,74', ink: 'one', thick: 2 },
            { dot: [10, 38], ink: 'one' },
            { dot: [166, 87.5], ink: 'ink' },
            { says: 'Market: $50.20 now', at: [20, 26] },
            { says: 'Limit at $48', at: [10, 106], look: 'quiet' },
            { says: 'Filled, $48', at: [170, 106], lean: 'middle' },
            { says: 'Mon', at: [10, 130], look: 'quiet' },
            { says: 'Thu', at: [244, 130], lean: 'end', look: 'quiet' },
          ],
          label: 'A market order and a limit order on one price line: the market order takes $50.20 on Monday, and the limit order waits at $48 and fills there on Wednesday',
          caption: 'A made-up share over four days',
        },
        line: "A market order takes today's price.",
        lines: [
          'A limit order waits for yours.',
          'A market order fills at once, at whatever price is on offer.',
          'In a fast market that can differ from the last price you saw.',
          'A limit order names a price and fills only there or better.',
          'If the price never gets there, it never fills.',
        ],
        tryIt: { says: "Lyra's practice account has no order types" },
      },
      {
        kind: 'question',
        line: 'You place a limit order to buy at $48, and the price never falls below $50: what happens?',
        answers: [
          { value: 'nothing', label: 'Nothing is bought', why: 'A limit order fills only at its price or better.' },
          { value: 'at-50', label: 'It buys at $50', why: 'That is what a market order would do.' },
          { value: 'close', label: 'It buys at the close', why: 'A limit order does not turn into a market order.' },
        ],
        right: 'nothing',
      },
    ],
    learned: 'You can tell a market order from a limit order.',
  },
  {
    id: 'stops-and-stop-limits',
    title: 'Stops and stop-limits',
    minutes: 2,
    cards: [
      {
        kind: 'picture',
        picture: {
          kind: 'sketch',
          size: [254, 138],
          parts: [
            { line: '10,54 244,54', ink: 'quiet', dash: '4 4' },
            { line: '10,26 70,33.2 130,38 190,46', ink: 'one', thick: 2 },
            { line: '190,46 244,94', ink: 'negative', thick: 2, dash: '4 4' },
            { dot: [190, 46], ink: 'one' },
            { dot: [244, 94], ink: 'negative' },
            { says: 'Closed $46', at: [190, 20], lean: 'end' },
            { says: 'Stop set at $45', at: [10, 70], look: 'quiet' },
            { says: 'Opened $40: sold here', at: [244, 114], lean: 'end', tone: 'negative' },
            { says: 'Mon', at: [10, 134], look: 'quiet' },
            { says: 'Thu close', at: [190, 134], lean: 'middle', look: 'quiet' },
            { says: 'Fri', at: [244, 134], lean: 'end', look: 'quiet' },
          ],
          label: 'A stop at $45 and a gap: the share closes at $46 on Thursday, opens at $40 on Friday, and the stop sells there',
          caption: 'A made-up share over five days',
        },
        line: 'A stop sells after its price is crossed, not at it.',
        lines: [
          'A stop becomes a market order once the price touches it.',
          'If the price jumps past it overnight, it sells at the next price, which can be far lower.',
          'A stop-limit will not sell below its limit.',
          'In a gap like this one it may not sell at all.',
        ],
        tryIt: { screen: 'position-size', does: 'with its stop price', note: ["Lyra's calculator assumes the stop sells at its price."] },
      },
      {
        kind: 'question',
        line: 'Your stop is at $45, and the share closes at $46 and opens next day at $40: where does a plain stop sell?',
        answers: [
          { value: 'at-45', label: 'At $45', why: 'The price never traded at $45: it jumped past.' },
          { value: 'near-40', label: 'Near $40', why: 'Once crossed, a stop sells at the next price on offer.' },
          { value: 'none', label: 'It does not sell', why: 'That can happen with a stop-limit, not a plain stop.' },
        ],
        right: 'near-40',
      },
    ],
    learned: 'You know a stop sets when to sell, not the price.',
  },
  {
    id: 'short-selling',
    title: 'Short selling',
    minutes: 2,
    cards: [
      {
        kind: 'picture',
        picture: {
          kind: 'sketch',
          size: [254, 140],
          parts: [
            { shape: `10,20 ${short(50)},55 10,55`, fill: 'positive-tint' },
            { shape: `${short(50)},55 244,118 244,55`, fill: 'negative-tint' },
            { line: '10,55 244,55', ink: 'rule' },
            { line: `10,20 ${short(50)},55 244,118`, ink: 'ink', thick: 2 },
            { dot: [short(50), 55], ink: 'ink' },
            { says: 'Most you can gain: $50', at: [10, 12], tone: 'positive' },
            { says: 'No floor to the loss', at: [244, 48], lean: 'end', tone: 'negative' },
            { says: 'Sold short at $50', at: [10, 90] },
            { says: '$0', at: [10, 136], look: 'quiet' },
            { says: 'Share price later', at: [127, 136], lean: 'middle', look: 'quiet' },
            { says: '$140', at: [244, 136], lean: 'end', look: 'quiet' },
          ],
          label: 'The payoff of a share sold short at $50: the most it can gain is $50, if the price falls to nought, and its loss keeps growing as the price rises',
          caption: 'Made-up figures, for one share',
        },
        line: 'A short gains when the price falls.',
        lines: [
          'Its loss has no ceiling.',
          'You borrow shares, sell them, and must buy them back later.',
          'A price can only fall to nought, so the gain is capped.',
          'A price can rise without limit, so the loss is not.',
          'The borrowed shares cost a fee while you wait, and the lender can ask for them back.',
        ],
        tryIt: NOT_HELD,
      },
      {
        kind: 'question',
        line: 'A share is sold short at $50: what is the most that can be lost?',
        answers: [
          { value: 'fifty', label: '$50 a share', why: 'That is the most it can gain, if the price falls to nought.' },
          { value: 'nothing', label: 'Nothing, if you wait', why: 'Waiting costs a fee, and the lender can ask for the shares back.' },
          { value: 'no-ceiling', label: 'There is no ceiling', why: 'The price can keep rising, and the short must buy back at it.' },
        ],
        right: 'no-ceiling',
      },
    ],
    learned: "You can say why a short's loss has no ceiling.",
  },
  {
    id: 'options-a-call',
    title: 'Options: a call',
    minutes: 2,
    cards: [
      {
        kind: 'picture',
        picture: {
          kind: 'sketch',
          size: [254, 128],
          parts: [
            { shape: `10,80 ${call(53)},80 ${call(50)},86.6 10,86.6`, fill: 'negative-tint' },
            { shape: `${call(53)},80 244,20.6 244,80`, fill: 'positive-tint' },
            { line: '10,80 244,80', ink: 'rule' },
            { line: `10,86.6 ${call(50)},86.6 244,20.6`, ink: 'ink', thick: 2 },
            { dot: [call(50), 86.6], ink: 'ink' },
            { says: 'Gains above $53', at: [236, 12], lean: 'end', tone: 'positive' },
            { says: 'Strike $50', at: [123, 70], lean: 'end' },
            { says: 'Most you can lose: the $3 paid', at: [10, 106], tone: 'negative' },
            { says: '$20', at: [10, 124], look: 'quiet' },
            { says: 'Share price at the end', at: [127, 124], lean: 'middle', look: 'quiet' },
            { says: '$80', at: [244, 124], lean: 'end', look: 'quiet' },
          ],
          label: 'The payoff of buying a $50 call for $3: below the strike the $3 paid is lost and no more, and it gains once the share is above $53',
          caption: 'Made-up figures, for one share',
        },
        line: 'A call is a paid right to buy at a set price.',
        lines: [
          'You pay a premium for the right, not the duty, to buy at the strike before a set date.',
          'That premium is the most a buyer can lose.',
          'If the price ends below the strike, the call expires worth nothing.',
          'Many do, and time runs against the buyer each day.',
        ],
        tryIt: NOT_HELD,
      },
      {
        kind: 'question',
        line: 'You pay $3 for a call with a $50 strike, and at the end date the share is at $52: how did the buyer do?',
        answers: [
          { value: 'gained-2', label: 'Gained $2 a share', why: 'That leaves out the $3 paid for it.' },
          { value: 'lost-1', label: 'Lost $1 a share', why: 'The call is worth $2, and it cost $3.' },
          { value: 'lost-3', label: 'Lost all $3', why: 'It ended above the strike, so it is still worth $2.' },
        ],
        right: 'lost-1',
      },
    ],
    learned: 'You can work out where a bought call breaks even.',
  },
  {
    id: 'options-a-put',
    title: 'Options: a put',
    minutes: 2,
    cards: [
      {
        kind: 'picture',
        picture: {
          kind: 'sketch',
          size: [254, 128],
          parts: [
            { shape: `10,20.6 ${call(47)},80 10,80`, fill: 'positive-tint' },
            { shape: `${call(47)},80 244,80 244,86.6 ${call(50)},86.6`, fill: 'negative-tint' },
            { line: '10,80 244,80', ink: 'rule' },
            { line: `10,20.6 ${call(50)},86.6 244,86.6`, ink: 'ink', thick: 2 },
            { dot: [call(50), 86.6], ink: 'ink' },
            { says: 'Gains below $47', at: [22, 12], tone: 'positive' },
            { says: 'Strike $50', at: [131, 70] },
            { says: 'Most you can lose: the $3 paid', at: [244, 106], lean: 'end', tone: 'negative' },
            { says: '$20', at: [10, 124], look: 'quiet' },
            { says: 'Share price at the end', at: [127, 124], lean: 'middle', look: 'quiet' },
            { says: '$80', at: [244, 124], lean: 'end', look: 'quiet' },
          ],
          label: 'The payoff of buying a $50 put for $3: it gains once the share is below $47, and above the strike the $3 paid is lost and no more',
          caption: 'Made-up figures, for one share',
        },
        line: 'A put is a paid right to sell at a set price.',
        lines: [
          'It gains as the price falls below the strike.',
          'People buy one as cover for shares they hold, or to back a fall.',
          'If the price ends above the strike, the put expires worth nothing and the premium is gone.',
          'Selling a put is a different trade: the seller takes on a duty to buy.',
        ],
        tryIt: NOT_HELD,
      },
      {
        kind: 'question',
        line: 'You pay $3 for a put with a $50 strike, and at the end date the share is at $55: what is the put worth?',
        answers: [
          { value: 'nothing', label: 'Nothing', why: 'Above the strike a put expires worthless, and the $3 is gone.' },
          { value: 'five', label: '$5 a share', why: 'A put gains below the strike, not above it.' },
          { value: 'three', label: '$3 a share', why: 'The premium is not handed back.' },
        ],
        right: 'nothing',
      },
    ],
    learned: 'You can say when a bought put pays, and when it expires worthless.',
  },
  SELLING_A_CALL,
  {
    id: 'margin-loans',
    title: 'Margin loans',
    minutes: 2,
    cards: [
      {
        kind: 'picture',
        picture: {
          kind: 'sketch',
          size: [254, 128],
          parts: [
            { says: 'Your $10,000', at: [10, 14], look: 'quiet' },
            { box: [10, 22, 117, 22], fill: 'one' },
            { box: [91.9, 22, 35.1, 22], fill: 'negative' },
            { says: 'Yours: down 30%', at: [136, 38], tone: 'negative' },
            { says: 'Plus $10,000 borrowed', at: [10, 74], look: 'quiet' },
            { box: [10, 82, 117, 22], fill: 'one' },
            { box: [56.8, 82, 70.2, 22], fill: 'negative' },
            { box: [127, 82, 117, 22], fill: 'quiet' },
            { says: 'Yours: down 60%', at: [10, 122], tone: 'negative' },
            { says: 'Loan, owed in full', at: [244, 122], lean: 'end' },
          ],
          note: ['Blue is your own money.', 'Red is lost.', 'Grey is the loan.'],
          label: 'The same 30% fall with and without a loan: $10,000 of your own is down 30%, and with another $10,000 borrowed your own money is down 60% while the loan is owed in full',
          caption: 'Made-up figures; the same 30% fall both times',
        },
        line: 'Borrowing to buy doubles the fall as well as the rise.',
        lines: [
          'The loan does not shrink when prices fall, so the whole loss lands on your own money.',
          'Interest is charged all the while.',
          "If your share drops under the lender's limit, they ask for more money at once or sell your shares at the low.",
          'That is a margin call.',
        ],
        tryIt: NOT_HELD,
      },
      {
        kind: 'question',
        line: 'You put in $10,000 and borrow $10,000, and the shares fall 30%: how much of your own money is left?',
        answers: [
          { value: 'seven', label: '$7,000', why: 'That is a 30% fall on your own money alone, with no loan.' },
          { value: 'fourteen', label: '$14,000', why: 'That is what the shares are worth before the loan is repaid.' },
          { value: 'four', label: '$4,000', why: '$20,000 becomes $14,000, and the $10,000 loan is still owed.' },
        ],
        right: 'four',
      },
    ],
    learned: 'You can work out what a fall does to your own money when part is borrowed.',
  },
  {
    id: 'leveraged-and-inverse-funds',
    title: 'Leveraged and inverse funds',
    minutes: 2,
    cards: [
      {
        kind: 'picture',
        picture: {
          kind: 'sketch',
          size: [254, 138],
          parts: [
            { line: '10,70 37,46 64,70 91,46 118,70 145,46 172,70', ink: 'ink', thick: 2 },
            { line: '10,70 37,22 64,74.4 91,27.3 118,78.6 145,32.3 172,83', ink: 'one', thick: 2 },
            { line: '10,70 37,94 64,74.4 91,97.8 118,78.6 145,101.7 172,83', ink: 'two', thick: 2 },
            { dot: [172, 70], ink: 'ink' },
            { dot: [172, 83], ink: 'one' },
            { says: 'Index: 100', at: [182, 70] },
            { says: 'Both funds: 95', at: [172, 120], lean: 'end' },
            { says: 'Start', at: [10, 134], look: 'quiet' },
            { says: 'Day 6', at: [172, 134], lean: 'end', look: 'quiet' },
          ],
          keys: [
            { name: '2x fund', slot: 1 },
            { name: 'Inverse fund', slot: 2 },
          ],
          label: 'An index, a 2x fund and an inverse fund over six swinging days: the index ends where it began, at 100, and both funds end near 95',
          caption: 'Made-up figures over six trading days',
        },
        line: 'They match the index for a day, not for a year.',
        lines: [
          "A 2x fund aims at twice the index's move each day.",
          'An inverse fund aims at the opposite.',
          'Both reset daily, so the days compound.',
          'When a market swings and ends flat, both can end lower, as here.',
          'The longer and choppier the hold, the wider the gap.',
          'Fees are higher too.',
        ],
        tryIt: { says: 'Lyra has no screen that shows this' },
      },
      {
        kind: 'question',
        line: 'An index swings for six days and ends where it began: where can a 2x fund end?',
        answers: [
          { value: 'same', label: 'Where it began', why: 'It matches twice the index for a day, not across six.' },
          { value: 'lower', label: 'Lower than it began', why: "It doubles each day's move, and the days compound." },
          { value: 'double', label: 'Twice as high', why: 'The index ended flat, so there is no rise to double.' },
        ],
        right: 'lower',
      },
    ],
    learned: 'You know these funds aim at one day, not at a long hold.',
  },
  FUTURES,
  CFDS,
];

export const ORDERS_AND_INSTRUMENTS: Track = {
  id: 'orders-and-instruments',
  title: 'Orders and instruments',
  about: 'How each one works, and its risk as a fact.',
  lessons: LESSONS,
};
