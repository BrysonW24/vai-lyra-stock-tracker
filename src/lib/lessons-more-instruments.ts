import type { Lesson, Track } from '@/lib/lessons';

/**
 * Five more lessons (learn-lessons-new-instruments-2-v3.html, the plan's files 50 to 54): selling a call, futures and
 * CFDs join "Orders and instruments", and franking and tax on a sale make a new last track, "Dividends and tax". Each
 * says what the thing is and states its risk as a fact. None is advice, and the two tax lessons say Lyra is not a tax
 * adviser.
 *
 * Every figure is made up but one: 68 in 100 retail clients lost money on CFDs in the year to June 2024, from ASIC
 * Report 828 (January 2026). Change it when ASIC publishes a newer count.
 *
 * Two dates end what these lessons say. ASIC's limit on a retail client's CFD loss runs to 23 May 2027 unless
 * renewed. The half of a gain left out after 12 months covers growth up to 30 June 2027: the tax office's page
 * "Capital gains tax reform" (QC 108170) says a different rule starts for gain made from 1 July 2027. The tax lesson
 * says the rule ends and does not teach the new one, so it has to be written again for July 2027. The picture's
 * caption names that page and the day it was read, in the words of `CGT_SOURCE_LINES` (src/lib/cgt.ts).
 *
 * The franking lesson gives no number of days for how long shares must be held: the tax office's rule was read only
 * through search results, so the figure stays out until someone opens the page and can name it and its date.
 *
 * The sums: a sold $50 call pays $3 and no more; with the share bought at $50 it loses below $47, and without the
 * share it loses above $53 with no limit. 100 units at $50, 51, 49, 46 and 44 move a $500 deposit by +100, -200, -300
 * and -200, to $100 owed. A$1,000 behind an A$5,000 position loses A$500 on a 10% fall. A$100 of profit taxed at 30%
 * pays out A$70; at 15%, 30% and 45% the tax on the A$100 is 15, 30 and 45, against 30 already paid.
 */

/** Where a price from $25 to $75 sits across the sheet. */
const at = (price: number) => Math.round((10 + ((price - 25) / 50) * 234) * 10) / 10;

export const SELLING_A_CALL: Lesson = {
  id: 'options-selling-a-call',
  title: 'Options: selling a call',
  minutes: 2,
  cards: [
    {
      kind: 'picture',
      picture: {
        kind: 'sketch',
        size: [254, 206],
        parts: [
          { says: 'Covered: you own the share', at: [10, 12] },
          { shape: `10,40 ${at(47)},40 10,75.2`, fill: 'negative-tint' },
          { shape: `${at(47)},40 ${at(50)},35.2 244,35.2 244,40`, fill: 'positive-tint' },
          { line: '10,40 244,40', ink: 'rule' },
          { line: `10,75.2 ${at(50)},35.2 244,35.2`, ink: 'ink', thick: 2 },
          { dot: [at(50), 35.2], ink: 'ink' },
          { says: 'Gain stops at $3', at: [244, 28], lean: 'end', tone: 'positive' },
          { says: 'A fall is still yours', at: [244, 68], lean: 'end', tone: 'negative' },
          { says: 'Uncovered: you do not own it', at: [10, 118] },
          { shape: `10,146 ${at(53)},146 ${at(50)},141.2 10,141.2`, fill: 'positive-tint' },
          { shape: `${at(53)},146 244,181.2 244,146`, fill: 'negative-tint' },
          { line: '10,146 244,146', ink: 'rule' },
          { line: `10,141.2 ${at(50)},141.2 244,181.2`, ink: 'ink', thick: 2 },
          { dot: [at(50), 141.2], ink: 'ink' },
          { says: 'No limit on the loss', at: [10, 176], tone: 'negative' },
          { says: '$25', at: [10, 202], look: 'quiet' },
          { says: '$50', at: [127, 202], lean: 'middle', look: 'quiet' },
          { says: '$75', at: [244, 202], lean: 'end', look: 'quiet' },
        ],
        label: 'The gain and loss of selling a $50 call for $3, with the share and without it: covered, the gain stops at $3 and a fall is still yours, and uncovered, the loss has no limit as the price rises',
        caption: 'Made-up figures, for one share bought at $50',
      },
      line: 'Selling an option pays you now and binds you later.',
      lines: [
        'Here you are paid $3 and must sell the share at $50 if asked.',
        'If you own it, a rise past $50 goes to the buyer.',
        'If you do not, it has to be bought at any price to hand over.',
        'A price can keep rising, so the loss has no limit.',
      ],
      tryIt: { screen: 'apple', does: 'see how far its price has moved', group: 'research' },
    },
    {
      kind: 'question',
      line: 'You sell a $50 call for $3 on a share you do not own, and the share goes to $80: what happens?',
      answers: [
        { value: 'keep', label: 'You keep the $3', why: 'Only if the share stays at or under $50.' },
        { value: 'lose-27', label: 'You lose $27', why: 'You buy at $80, hand it over at $50, and keep the $3.' },
        { value: 'stops', label: 'Your loss stops at $3', why: '$3 is the most you can gain.' },
      ],
      right: 'lose-27',
    },
  ],
  learned: 'You can say why a call sold without the share has no limit on its loss.',
};

/** The deposit after each day, as a column: its foot on the nought line at 80, a tenth of a pixel to the dollar. */
const column = (middle: number, dollars: number): [number, number, number, number] => (dollars >= 0 ? [middle - 17, 80 - dollars / 10, 34, dollars / 10] : [middle - 17, 80, 34, -dollars / 10]);

export const FUTURES: Lesson = {
  id: 'futures',
  title: 'Futures',
  minutes: 2,
  cards: [
    {
      kind: 'picture',
      picture: {
        kind: 'sketch',
        size: [254, 126],
        parts: [
          { box: column(30, 500), fill: 'one' },
          { box: column(78, 600), fill: 'one' },
          { box: column(127, 400), fill: 'one' },
          { box: column(176, 100), fill: 'one' },
          { box: column(224, -100), fill: 'negative' },
          { line: '10,80 244,80', ink: 'rule' },
          { says: 'Deposit', at: [30, 12], lean: 'middle', look: 'quiet' },
          { says: '$500', at: [30, 26], lean: 'middle' },
          { says: '+100', at: [78, 14], lean: 'middle', tone: 'positive' },
          { says: '-200', at: [127, 34], lean: 'middle', tone: 'negative' },
          { says: '-300', at: [176, 64], lean: 'middle', tone: 'negative' },
          { says: '-200', at: [224, 64], lean: 'middle', tone: 'negative' },
          { says: 'You owe $100', at: [244, 46], lean: 'end', tone: 'negative' },
          { says: 'Start', at: [30, 106], lean: 'middle', look: 'quiet' },
          { says: 'Mon', at: [78, 106], lean: 'middle', look: 'quiet' },
          { says: 'Tue', at: [127, 106], lean: 'middle', look: 'quiet' },
          { says: 'Wed', at: [176, 106], lean: 'middle', look: 'quiet' },
          { says: 'Thu', at: [224, 106], lean: 'middle', look: 'quiet' },
          { says: '$50', at: [30, 122], lean: 'middle', look: 'quiet' },
          { says: '$51', at: [78, 122], lean: 'middle', look: 'quiet' },
          { says: '$49', at: [127, 122], lean: 'middle', look: 'quiet' },
          { says: '$46', at: [176, 122], lean: 'middle', look: 'quiet' },
          { says: '$44', at: [224, 122], lean: 'middle', look: 'quiet' },
        ],
        note: ['Under each day is the price, for 100 units.'],
        label: 'A $500 deposit settled day by day as the price goes from $50 to $44: up $100, then down $200, $300 and $200, until $100 is owed',
        caption: 'Made-up figures',
      },
      line: 'A future is a promise to trade at a set price on a set day.',
      lines: [
        'Both sides are bound.',
        'You put down a deposit, called margin, not the full price.',
        "Each day's move is settled in cash.",
        'When the deposit runs low you must add money, often at once, or be closed out.',
        'Here a 12% fall cost more than the whole deposit.',
      ],
      tryIt: { screen: 'commodities', does: 'these are futures prices', group: 'research' },
    },
    {
      kind: 'question',
      line: 'You put down a $500 deposit on a future, and the price falls day after day: what can happen?',
      answers: [
        { value: 'at-most', label: 'You lose $500 at most', why: 'The deposit is not the most you can lose.' },
        { value: 'set-day', label: 'Nothing until the set day', why: 'Moves are settled every day, not at the end.' },
        { value: 'owe-more', label: 'You can owe more than $500', why: "Each day's loss is settled in cash, and the deposit is not a limit." },
      ],
      right: 'owe-more',
    },
  ],
  learned: "You know a future's deposit is not the most you can lose.",
};

export const CFDS: Lesson = {
  id: 'cfds',
  title: 'CFDs',
  minutes: 2,
  cards: [
    {
      kind: 'picture',
      picture: {
        kind: 'sketch',
        size: [254, 170],
        parts: [
          { says: 'Your A$1,000', at: [10, 12] },
          { box: [10, 18, 234, 14], fill: 'rule' },
          { box: [10, 18, 46.8, 14], fill: 'one' },
          { says: 'moves a A$5,000 position', at: [244, 46], lean: 'end', look: 'quiet' },
          { says: 'A 10% fall takes A$500,', at: [10, 66], tone: 'negative' },
          { says: 'half your money', at: [10, 80], tone: 'negative' },
          { grid: [10, 90, 80, 48], across: 10, down: 6, gap: [1.5, 1.5], fill: 'negative' },
          { grid: [10, 138, 64, 8], across: 8, down: 1, gap: [1.5, 1.5], fill: 'negative' },
          { grid: [74, 138, 16, 8], across: 2, down: 1, gap: [1.5, 1.5], fill: 'rule' },
          { grid: [10, 146, 80, 24], across: 10, down: 3, gap: [1.5, 1.5], fill: 'rule' },
          { says: '68 in 100 retail', at: [100, 116] },
          { says: 'clients lost money', at: [100, 130] },
          { says: 'ASIC, year to June 2024', at: [100, 148], look: 'quiet' },
        ],
        label: 'A small deposit on a large position, and how many people lost: A$1,000 moves a A$5,000 position, so a 10% fall takes A$500, and 68 in 100 retail clients lost money in the year to June 2024',
        caption: 'Loss count from ASIC Report 828, January 2026; other figures made up',
      },
      line: 'A CFD is a bet on a price move: you never own the share.',
      lines: [
        'CFD is short for contract for difference.',
        'You and the provider settle the change in price.',
        'A small deposit moves a much larger position, and the provider charges for the rest.',
        'A loss can pass your deposit and take all the money in the account.',
        "For retail clients in Australia, ASIC's rules stop it there.",
      ],
      tryIt: { screen: 'calculators', does: 'Position size', note: ["ASIC's limit on a retail client's loss runs to 23 May 2027 unless renewed."] },
    },
    {
      kind: 'question',
      line: 'You buy a CFD on a share: what do you own?',
      answers: [
        { value: 'share', label: 'The share', why: 'You never own the share.' },
        { value: 'contract', label: 'A contract with the provider', why: 'You and the provider settle the change in price.' },
        { value: 'part', label: 'A part of the share', why: 'No part of it, only the contract.' },
      ],
      right: 'contract',
    },
  ],
  learned: 'You know a CFD is a bet on a price, not a share you own.',
};

/** The tax on A$100 at a rate, as a bar on the same scale as the profit above it. */
const tax = (y: number, rate: number): [number, number, number, number] => [10, y, Math.round(rate * 23.4) / 10, 12];

const FRANKING: Lesson = {
  id: 'dividends-and-franking',
  title: 'Dividends and franking',
  minutes: 2,
  cards: [
    {
      kind: 'picture',
      picture: {
        kind: 'sketch',
        size: [254, 190],
        parts: [
          { says: 'A company makes A$100', at: [10, 12] },
          { box: [10, 20, 70.2, 16], fill: 'quiet' },
          { box: [80.2, 20, 163.8, 16], fill: 'one' },
          { says: 'A$30 tax paid', at: [10, 52], look: 'quiet' },
          { says: 'A$70 paid to you', at: [244, 52], lean: 'end' },
          { says: 'Your tax on the A$100', at: [10, 78] },
          { line: '80.2,84 80.2,176', ink: 'quiet', dash: '3 3' },
          { box: tax(88, 15), fill: 'one' },
          { says: 'A$30 already paid', at: [86, 98], look: 'quiet' },
          { says: 'Your rate 15%', at: [10, 114], look: 'quiet' },
          { says: 'A$15 back to you', at: [244, 114], lean: 'end', tone: 'positive' },
          { box: tax(124, 30), fill: 'one' },
          { says: 'Your rate 30%', at: [10, 150], look: 'quiet' },
          { says: 'Nothing more to pay', at: [244, 150], lean: 'end' },
          { box: tax(160, 45), fill: 'one' },
          { box: [80.2, 160, 35.1, 12], fill: 'negative' },
          { says: 'Your rate 45%', at: [10, 186], look: 'quiet' },
          { says: 'A$15 more to pay', at: [244, 186], lean: 'end', tone: 'negative' },
        ],
        label: 'One profit and the tax on it: a company makes A$100, pays A$30 tax and pays A$70 to you, and at a rate of 15% A$15 comes back, at 30% nothing more is owed, and at 45% A$15 more is owed',
        caption: 'Made-up figures for an Australian resident, Medicare levy left out',
      },
      line: 'A franking credit is tax the company already paid for you.',
      lines: [
        'You add the dividend and the credit to your income, then take the credit off your tax.',
        'Any left over can be refunded.',
        'You usually need to have held the shares for a minimum time.',
        'Companies in the United States do not attach these credits.',
        'Lyra is not a tax adviser.',
      ],
      tryIt: { screen: 'dividends', does: 'type a yield', note: ['For an Australian resident.', 'Medicare levy left out.', 'Lyra is not a tax adviser.'] },
    },
    {
      kind: 'question',
      line: 'A company pays 30% tax and sends you a fully franked dividend, and your own rate is 15%: what happens?',
      answers: [
        { value: 'back', label: 'Some tax comes back to you', why: 'The company paid more tax on that profit than you owe.' },
        { value: 'more', label: 'You pay 15% more', why: 'The credit covers what you owe, and more.' },
        { value: 'lost', label: 'The credit is lost', why: 'Any credit left over can be refunded.' },
      ],
      right: 'back',
    },
  ],
  learned: 'You can say what a franking credit is.',
};

const TAX_ON_A_SALE: Lesson = {
  id: 'tax-on-a-sale',
  title: 'Tax on a sale',
  minutes: 2,
  cards: [
    {
      kind: 'picture',
      picture: {
        kind: 'sketch',
        size: [254, 128],
        parts: [
          { says: 'Held 10 months: A$1,000 gain', at: [10, 12] },
          { box: [10, 20, 234, 16], fill: 'one' },
          { says: 'A$1,000 is taxed', at: [10, 52], look: 'quiet' },
          { says: 'Held 14 months: A$1,000 gain', at: [10, 84] },
          { box: [10, 92, 117, 16], fill: 'one' },
          { box: [127, 92, 117, 16], fill: 'rule' },
          { says: 'A$500 is taxed', at: [10, 124], look: 'quiet' },
          { says: 'A$500 left out', at: [244, 124], lean: 'end', look: 'quiet' },
        ],
        label: 'The same A$1,000 gain sold before and after 12 months: held 10 months, all A$1,000 is taxed, and held 14 months, A$500 is taxed and A$500 is left out',
        caption: 'A made-up gain on shares sold before 1 July 2027; the rule is from the Australian Taxation Office, "Capital gains tax reform", updated 18 Dec 2026, read 25 Dec 2026',
      },
      line: 'Held over 12 months, half the gain is left out.',
      lines: [
        'What is taxed is added to your income for the year.',
        'This rule covers growth up to 30 June 2027.',
        'For growth from 1 July 2027 the half goes, and a different rule starts.',
        'Lyra is not a tax adviser.',
        'A registered tax agent can say what applies to you.',
      ],
      tryIt: { screen: 'check-a-trade', does: 'pick Selling', group: 'desk', note: ['For an Australian resident.', 'Covers growth up to 30 June 2027.', 'Lyra is not a tax adviser.'] },
    },
    {
      kind: 'question',
      line: 'You sell for a A$1,000 gain after 14 months, before 1 July 2027: how much is taxed?',
      answers: [
        { value: 'all', label: 'A$1,000', why: 'That is the gain held 12 months or less.' },
        { value: 'none', label: 'Nothing', why: 'Half is left out, not all of it.' },
        { value: 'half', label: 'A$500', why: 'Held over 12 months, half the gain is left out.' },
      ],
      right: 'half',
    },
  ],
  learned: 'You know what 12 months changes, and that the rule ends for growth from 1 July 2027.',
};

export const DIVIDENDS_AND_TAX: Track = {
  id: 'dividends-and-tax',
  title: 'Dividends and tax',
  about: 'What franking is, and what 12 months changes.',
  lessons: [FRANKING, TAX_ON_A_SALE],
};
