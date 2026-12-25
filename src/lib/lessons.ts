import type { ComponentProps } from 'react';
import type { MarkedChart } from '@/components/ScreenKitMarked';
import type { BandChart } from '@/components/ScreenKitShaded';
import type { ChartKey } from '@/components/ScreenKitCharts';
import type { Sketch, SketchPart } from '@/components/education/LessonSketch';
import { AVERAGES_CHECK, AVERAGES_MISTAKES, BAND_CHECK, BAND_MISTAKES, BOLLINGER_CHART, MACD_CHECK, MACD_MISTAKES, MACD_PICTURE, MOMENTUM_CHECK, MOMENTUM_MISTAKES, MOMENTUM_PICTURE, MOVING_AVERAGES_PICTURE, NOT_KNOWN_CHECK, NOT_KNOWN_MISTAKES, NOT_KNOWN_PICTURE, OVERSOLD_PICTURE, RSI_CHECK, RSI_MISTAKES, place, placeBeside } from '@/lib/lesson-charts';
import { DIVIDENDS_AND_TAX } from '@/lib/lessons-more-instruments';
import type { PayoffPoint } from '@/components/ScreenKitShaded';
import { ORDERS_AND_INSTRUMENTS } from '@/lib/lessons-orders';
import { STRONG_SCORE, WATCH_SCORE } from '@/lib/score-bands';

/**
 * Learn's lessons (learn-lesson.html): short cards a thumb can tap through, one idea per card, one
 * question, then a win. Lessons are written here as data, in plain words, and served as they are: no
 * model writes or serves one. Every figure is made up and says so. A well-known ticker may stand over made-up
 * figures in a picture's `caption` ("MSFT · made-up figures") and nowhere else: no lesson says anything about a
 * real company, and none says to buy or sell.
 *
 * Only tracks with written lessons are listed. More tracks join this list as their lessons are written
 * and approved (the proposed list is in learn-home.html).
 */

/**
 * A picture for a card, always with a scale (learn-lesson-v3.html): `label` is what a screen reader hears, and
 * `caption` says under it that the figures are made up.
 */
export type LessonPicture = { label: string; caption: string } & (
  /** One price or index line. `marks` are its gridlines, top first; `days` run along the foot. */
  | { kind: 'line'; points: number[]; marks: number[]; unit?: '$'; days: string[] }
  /** Lines on one scale that starts at nought, with an optional dashed level that has a name. */
  | { kind: 'lines'; lines: Array<{ name: string; points: number[] }>; unit?: '%'; days: string[]; level?: { at: number; name: string } }
  /** A bar each way from nought, one row a name. */
  | { kind: 'moves'; rows: Array<{ name: string; value: number }>; unit?: '%' }
  /** Amounts side by side, each a share of `of`. Rows with no `tone` are grey, the last in the accent. `mark` is one height to read them all against. */
  | { kind: 'amounts'; rows: Array<{ name: string; value: number; text: string; tone?: 'quiet' | 'accent' | 'positive' | 'negative' }>; of: number; mark?: { at: number; name: string } }
  /** A shape with its parts named on it (`MarkedChart`), and signs to tick off under it. */
  | ({ kind: 'marked'; /** What its marks are, for the key under it. */ markName?: string; signs?: Array<{ name: string; second?: string }> } & Omit<ComponentProps<typeof MarkedChart>, 'label'>)
  /** A price inside a shaded band (`BandChart`), in dollars, with what each colour is under it. */
  | ({ kind: 'band'; days: string[]; keys: ChartKey[] } & Pick<ComponentProps<typeof BandChart>, 'points' | 'band' | 'middle' | 'notes'>)
  /** What a trade makes or loses at each end price (`PayoffChart`): the line's corners, and the words for its gain, its loss, its break-even and its foot. */
  | { kind: 'payoff'; points: PayoffPoint[]; gain?: string; lose?: string; even?: string; across: string }
  /** A drawing of its own, for an idea no chart above can show (`LessonSketch`). */
  | ({ kind: 'sketch'; /** Short sentences under the drawing that say how to read it. */ note?: string[] } & Sketch)
);

/**
 * One answer to a lesson's question. As written it is a row of words. It can also be answered with a picture
 * (`LessonPictureAnswers`, learn-lessons-new-instruments-b-v3.html), in one of two ways:
 * - every answer has a `picture`: three small pictures to tap, side by side;
 * - the question has `on`, and an answer with a `spot` is a ring to tap on that picture. An answer with no spot is a
 *   row under the picture ("It never fills"). At least one answer has a spot.
 * `label` stays in both: it is the button's spoken name, and is not printed on a picture, where it would give the
 * answer away. `shows` is the reply to a tap: the picture drawn again with the mistake marked. For a picture answer it
 * is drawn under the `why`; for a point it takes the place of the question's own picture. Every wrong answer has one, with
 * the mistake labelled on it, and a test holds the lessons to that. Nothing about an answer is saved: the lesson's tick,
 * which the right tap earns, is the only thing kept.
 */
export type LessonAnswerData = {
  value: string;
  label: string;
  why: string;
  picture?: LessonPicture;
  /** One to three words printed under a picture or on a row ("$4,000 yours"). Left out, a picture gets its letter, A to C, and a row its label. */
  says?: string;
  /**
   * Where the point sits on the question's picture: hundredths of the width and of the height of the plot itself, from
   * its top left. The plot is the chart's own box (a 'marked' picture's `[data-marked-chart]`, else its first drawing),
   * without the days, the key or the caption under it, so a spot holds its place at every width. Not `at`: that word
   * already means a place in a marked picture's points, and a sketch's own units.
   */
  spot?: [x: number, y: number];
  shows?: LessonPicture;
};

/** The screens a lesson's "Try it" row can open. Add one here only when its page exists. */
export const TRY_SCREENS = {
  practice: { name: 'Practice', href: '/education/practice' },
  watchlist: { name: 'Watchlist', href: '/watchlist' },
  trades: { name: 'Trade log', href: '/trades' },
  'paper-bot': { name: 'Paper Bot', href: '/paper-bot' },
  calculators: { name: 'Calculators', href: '/calculators' },
  radar: { name: 'Radar', href: '/radar' },
  apple: { name: 'Any share', href: '/tickers/AAPL' },
  /** The Dividend row is read only for a share that trades in US dollars. */
  'us-share': { name: "A US share's page", href: '/tickers/AAPL' },
  'apple-more': { name: "A share's page, More", href: '/tickers/AAPL/more' },
  'nvidia-page': { name: "A share's page", href: '/tickers/NVDA' },
  'nvidia-more': { name: "A share's page, More", href: '/tickers/NVDA/more' },
  charts: { name: 'Charts', href: '/charts' },
  calendar: { name: 'Calendar', href: '/calendar' },
  'plan-a-trade': { name: 'Plan a trade', href: '/plan' },
  'position-size': { name: 'Calculators, Position size', href: '/calculators' },
  dividends: { name: 'Calculators, Dividends', href: '/calculators' },
  cybersecurity: { name: 'Themes, Cybersecurity', href: '/themes/cybersecurity' },
  economy: { name: 'Australian Economy', href: '/economy' },
  portfolio: { name: 'Portfolio', href: '/portfolio' },
  'track-record': { name: 'How past signals did', href: '/track-record' },
  compound: { name: 'Calculators, Compound interest', href: '/calculators' },
  averaging: { name: 'Calculators, Dollar-cost averaging', href: '/calculators' },
  disclaimer: { name: 'Disclaimer', href: '/disclaimer' },
  commodities: { name: 'Commodities', href: '/commodities' },
  'check-a-trade': { name: 'Portfolio, Check a trade first', href: '/portfolio' },
} as const;
export type TryScreen = keyof typeof TRY_SCREENS;

export type LessonCardData =
  /**
   * A whole lesson on one card, picture first (learn-lesson-visuals-1-9-c-v3.html): the picture, one headline that says
   * what it shows, only what the picture cannot say, and a screen to try it on. Its question follows. The picture's
   * `caption` is the line under the card. A new lesson of this kind needs its entry here and nothing else.
   */
  | { kind: 'picture'; picture: LessonPicture; line: string; lines: string[]; /** A short list under the reading, a name and a line each: with a small silent picture (`art`), one under another; without, two across. */ rows?: Array<{ name: string; second: string; art?: Sketch }>; tryIt: { screen: TryScreen; /** What to do there. Empty when the screen's name says it all. */ does: string; /** The tile's colour, by what the reader does there. Practice when left out. */ group?: 'practice' | 'research' | 'discover' | 'desk'; /** More lines under the row, a sentence each, for what the screen leaves out. */ note?: string[] } | { /** Lyra has nowhere to try this: one plain line that says so, and the row opens nothing. */ says: string } }
  /** One idea: a small label, the big line, up to three short lines, and the picture it leads with. */
  | { kind: 'idea'; label: string; line: string; lines: string[]; picture?: LessonPicture }
  /** A short list under the big line: each row a name and one line, as the map of markets is drawn. */
  | { kind: 'list'; label: string; line: string; rows: Array<{ name: string; line: string }> }
  /**
   * One question with two or three answers, each with the one line that says why. With `on`, the answers are tapped on
   * that one picture: see `LessonAnswerData`.
   */
  | { kind: 'question'; line: string; answers: LessonAnswerData[]; right: string; on?: LessonPicture };

export interface Lesson {
  /**
   * A stable id, never reused or renamed: links from outside the app (the weekly note's "Worth exploring"
   * buttons) open a lesson by it, as /education/lesson/<track>/<id>, whatever its place in the track.
   * A finished lesson is saved on the device by it too (learn-progress.ts), so no two lessons in any track share one.
   */
  id: string;
  title: string;
  /** About how long the lesson takes, in minutes. */
  minutes: number;
  /** The idea cards and the question, in order. The win card follows them. */
  cards: LessonCardData[];
  /** The win card's line: what the reader can now do. */
  learned: string;
  /** The topic page with the longer explanation, linked from the win card. */
  topic?: string;
}

export interface Track {
  id: string;
  title: string;
  /** One line on what the track is for. */
  about: string;
  lessons: Lesson[];
}

/** Lesson 5 of How markets behave: $100,000 growing 8% a year less a yearly fee, compounded yearly for 30 years. A sum, not a forecast. */
const FEE_START = 100_000;
const FEE_YEARS = 30;
const FEE_GROWTH = 0.08;
export const feeEnd = (fee: number): number => Math.round(FEE_START * Math.pow(1 + FEE_GROWTH - fee, FEE_YEARS));
const dollars = (amount: number): string => `$${amount.toLocaleString('en-US')}`;
/** The balance year by year on the lesson's sheet: 28 to 160 across, and 16.2 down for each $100,000. */
const feeLine = (fee: number): string =>
  Array.from({ length: FEE_YEARS + 1 }, (_, year) => `${(28 + (year * 132) / FEE_YEARS).toFixed(1)},${(150 - 16.2 * Math.pow(1 + FEE_GROWTH - fee, year)).toFixed(1)}`).join(' ');
const [FEE_ONE, FEE_TWO, FEE_THREE] = [feeEnd(0.01), feeEnd(0.02), feeEnd(0.03)];

/** Lesson 6: made-up funds round the index line, four ahead of it and twenty behind. A shape, not a count of real funds. */
const FUNDS_AHEAD: Array<[number, number]> = [[114.7, 19.5], [159, 31.5], [195.9, 13.5], [235.2, 28.5]];
const FUNDS_BEHIND: Array<[number, number]> = [[73.4, 70.3], [104.1, 69.6], [130, 72.3], [151.8, 73.5], [178.7, 72.9], [206, 69.8], [237, 76.5], [81, 97.9], [113.7, 104.6], [140, 99.6], [171.5, 96.4], [197.4, 98.6], [216.5, 97.1], [245.1, 103.4], [71.9, 128.2], [103.9, 126.3], [130, 123.6], [151.8, 124.8], [185.5, 126.9], [208.7, 128.2]];

/** Lesson 7: one lane, from who pays through the adviser to you. */
const adviceLane = (top: number, payer: 'You' | 'Maker'): SketchPart[] => [
  { box: [0, top, 68, 40], round: 10, fill: payer === 'You' ? 'blue-tint' : 'accent-tint' },
  { box: [94, top, 68, 40], round: 10, fill: 'well' },
  { box: [188, top, 68, 40], round: 10, fill: 'blue-tint' },
  ...[73, 167].flatMap((left): SketchPart[] => [
    { line: `${left},${top + 20} ${left + 16},${top + 20}`, ink: 'quiet', thick: 1.5 },
    { line: `${left + 11},${top + 15} ${left + 16},${top + 20} ${left + 11},${top + 25}`, ink: 'quiet', thick: 1.5 },
  ]),
  { says: payer, at: [34, top + 24], lean: 'middle', look: payer === 'You' ? 'one' : undefined },
  { says: 'Adviser', at: [128, top + 24], lean: 'middle' },
  { says: 'You', at: [222, top + 24], lean: 'middle', look: 'one' },
];

/** Lesson 8: the gain that takes a loss back to where it began, both as shares: lose a half, and what is left has to double. */
export const gainNeeded = (loss: number): number => loss / (1 - loss);
const LOSSES = [0.2, 0.5, 0.75];
const percent = (share: number): string => `${Math.round(share * 100)}%`;
const lossWords = (loss: number): string => `Lose ${percent(loss)}, need ${percent(gainNeeded(loss))}`;
/** Its place on the lesson's sheet: no loss at the left to 80% at the right, and 32 up for each 100% of gain. */
const lossSpot = (loss: number): [number, number] => [Math.round(loss * 3200) / 10, Math.round(1400 - 320 * gainNeeded(loss)) / 10];
const LOSS_CURVE = Array.from({ length: 41 }, (_, step) => lossSpot(step / 50).join(',')).join(' ');

export const TRACKS: Track[] = [
  {
    id: 'lyra-itself',
    title: 'Lyra itself',
    about: 'The few ideas that make the rest of Lyra make sense.',
    lessons: [
      {
        id: 'what-a-share-is',
        title: 'What a share is',
        minutes: 2,
        cards: [
          {
            kind: 'idea',
            label: 'The idea',
            line: 'A share is a small piece of a company.',
            lines: ['Own one and you own a slice of the business.', 'A slice of its profits and its future is yours.', 'The share price is what people pay for that slice today.'],
          },
          {
            kind: 'idea',
            label: 'What it means',
            line: 'Over years, the price tends to follow the business.',
            lines: [
              'Say Harbour Bakery, a made-up company, opens more shops and earns more each year.',
              'Over time, people tend to pay more for a slice of a business that grows.',
              'Day to day, the price also moves on news, mood and noise.',
            ],
            picture: {
              kind: 'line',
              points: [8, 8.6, 8.3, 9.4, 9, 10.2, 9.7, 10.9, 10.5, 11.6, 12],
              marks: [12, 10, 8],
              unit: '$',
              days: ['Year 1', 'Year 3', 'Year 5'],
              label: "Harbour Bakery's made-up share price, rising unevenly from $8 to $12 over five years",
              caption: 'A made-up company',
            },
          },
          {
            kind: 'question',
            line: 'If you own one share of Harbour Bakery, what do you own?',
            answers: [
              { value: 'slice', label: 'A small slice of the business', why: 'A share is part ownership of the company.' },
              { value: 'loan', label: 'A loan to the business', why: 'That is a bond: a bond lends money, a share owns a slice.' },
              { value: 'promise', label: 'A promise of a set price later', why: 'No price is promised: it can rise or fall.' },
            ],
            right: 'slice',
          },
        ],
        learned: 'You know what a share is: a slice of a real business.',
      },
      {
        id: 'price-and-momentum',
        title: 'Price and momentum',
        minutes: 2,
        cards: [
          {
            kind: 'idea',
            label: 'The idea',
            line: 'Price is where a share is now.',
            lines: ['Momentum is which way it is moving, and how fast.', 'Two shares at the same price can be heading opposite ways.'],
          },
          {
            kind: 'idea',
            label: 'What it looks like',
            line: 'A fall that is slowing, then turning.',
            lines: ['A share that has fallen is not cheap just because it fell.', 'What matters is whether the fall is slowing and turning.', 'Lyra scores the change, not only the price.'],
            picture: {
              kind: 'line',
              points: [40, 38, 35, 33, 30, 29, 28.4, 28.2, 28.6, 29.4, 30.6],
              marks: [40, 35, 30, 25],
              unit: '$',
              days: ['Week 1', 'Week 3', 'Week 5'],
              label: 'A made-up price line that falls from $40 to $28, flattens, then turns up to about $31',
              caption: 'A made-up shape',
            },
          },
          {
            kind: 'question',
            line: 'Two shares cost $10 each, but only one has turned up this week: what is different?',
            answers: [
              { value: 'momentum', label: 'Their momentum', why: 'Same price, opposite directions: that difference is momentum.' },
              { value: 'price', label: 'Their price', why: 'Both cost $10, so price is the one thing they share.' },
              { value: 'nothing', label: 'Nothing', why: 'The price is the same, but only one is turning up.' },
            ],
            right: 'momentum',
          },
        ],
        learned: 'You can tell price from momentum.',
      },
      {
        id: 'rsi-in-plain-words',
        title: 'RSI in plain words',
        minutes: 3,
        cards: [
          {
            kind: 'idea',
            label: 'The idea',
            line: 'RSI is a gauge from 0 to 100.',
            lines: ['It compares recent rises with recent falls, usually over the last 14 periods.', 'Below 30 is the usual line for "sold hard".', 'Above 70 is the usual line for "bought hard".'],
          },
          {
            kind: 'idea',
            label: 'How to read it',
            line: 'Which way it turns matters as much as the number.',
            lines: ['Around 40 and rising: sold off, and now recovering.', 'Near 80: bought hard, and often stretched.', "Lyra's score favours RSI between 35 and 50 that is rising."],
            picture: {
              kind: 'lines',
              lines: [{ name: 'RSI', points: [44, 38, 33, 30, 29, 31, 34, 37, 40, 42] }],
              days: ['Day 1', 'Day 5', 'Day 10'],
              level: { at: 30, name: '30, sold hard' },
              label: 'A made-up RSI line that dips to 29, just under the dashed line at 30, then rises to 42',
              caption: 'A made-up two weeks',
            },
          },
          {
            kind: 'question',
            line: "If a share's RSI was 30 last week and is 42 today, what is it saying?",
            answers: [
              { value: 'recovering', label: 'It was sold hard and is recovering', why: 'Low and rising: the selling has eased.' },
              { value: 'soar', label: 'It is about to soar', why: 'RSI reads the buying and selling so far; it cannot tell how far a price will move.' },
              { value: 'bought', label: 'It has been bought too much', why: 'That is what a high reading says, usually above 70; 42 is in the middle.' },
            ],
            right: 'recovering',
          },
        ],
        learned: 'You can read RSI: where it is, and which way it is turning.',
        topic: 'rsi',
      },
      {
        id: 'macd-in-plain-words',
        title: 'MACD in plain words',
        minutes: 3,
        cards: [
          {
            kind: 'idea',
            label: 'The idea',
            line: 'MACD tracks the gap between a fast average of the price and a slow one.',
            lines: ['The usual settings are 12 and 26 periods, and Lyra uses them.', 'That gap is the MACD line; a 9-period average of it is the signal line.', 'When the MACD line is below its signal line, the push has been downward.'],
          },
          {
            kind: 'idea',
            label: 'How to read it',
            line: 'The bars show the MACD line against its signal line.',
            lines: ['Bars below zero that get smaller show the fall losing force.', "Lyra's score favours exactly that: bars below zero that are rising.", 'It backs a setup; it is not a promise of a turn.'],
            picture: {
              kind: 'moves',
              rows: [{ name: 'Mon', value: -1 }, { name: 'Tue', value: -0.8 }, { name: 'Wed', value: -0.6 }, { name: 'Thu', value: -0.4 }, { name: 'Fri', value: -0.2 }],
              label: 'Made-up MACD bars, all below zero and smaller each day from Monday to Friday',
              caption: 'A made-up week of MACD bars',
            },
          },
          {
            kind: 'question',
            line: 'What does it suggest when the MACD bars are below zero but smaller each day?',
            answers: [
              { value: 'easing', label: 'The fall is losing force', why: 'The MACD line is closing in on its signal line, so the downward push is fading.' },
              { value: 'rising', label: 'The share is rising fast', why: 'Bars below zero mean the MACD line is still under its signal line: the push has been downward.' },
              { value: 'same', label: 'Nothing has changed', why: 'Smaller bars are a change: the gap between the two lines is closing.' },
            ],
            right: 'easing',
          },
        ],
        learned: 'You can tell when MACD shows a fall losing force.',
        topic: 'macd-histogram',
      },
      {
        id: 'risk-comes-first',
        title: 'Risk comes first',
        minutes: 3,
        cards: [
          {
            kind: 'idea',
            label: 'The idea',
            line: 'An exit chosen before going in keeps a mistake small.',
            lines: ['Any idea can go wrong, however good it looks.', 'Choosing the exit first means deciding while calm, not in the moment.', 'A price can jump past an exit, so a loss can be bigger than planned.'],
          },
          {
            kind: 'idea',
            label: 'What it looks like',
            line: 'Work out the size from the loss you choose.',
            lines: ['Mia, a made-up investor, chooses to lose at most $100 on any one idea.', 'That is her choice, not a rule: yours is up to you.', 'With a limit she chose, ten ideas that go wrong cost a sum she knew in advance.'],
            picture: {
              kind: 'amounts',
              rows: [{ name: 'One idea goes wrong', value: 100, text: '$100' }, { name: 'Five go wrong', value: 500, text: '$500' }, { name: 'Ten go wrong', value: 1000, text: '$1,000' }],
              of: 1000,
              label: "What Mia's planned losses add up to",
              caption: 'Made up, at $100 an idea',
            },
          },
          {
            kind: 'question',
            line: 'If Mia sets her exit 5% below her price and will lose at most $100, how much can she put in?',
            answers: [
              { value: '2000', label: '$2,000', why: '5% of $2,000 is $100, the most she chose to lose.' },
              { value: '100', label: '$100', why: 'That is the most she chose to lose, not the amount she puts in.' },
              { value: '10000', label: '$10,000', why: '5% of $10,000 is $500, which is five times the loss she chose.' },
            ],
            right: '2000',
          },
        ],
        learned: 'You can work out how much to put in so a loss stays the size you chose.',
        topic: 'position-sizing',
      },
      {
        id: 'how-lyra-helps',
        title: 'How Lyra helps',
        minutes: 2,
        cards: [
          {
            kind: 'idea',
            label: 'The idea',
            line: 'Lyra watches the market so you do not have to.',
            lines: ['It scans many shares for one setup: a fall that is starting to turn.', 'Each name gets a score from 0 to 100.'],
          },
          {
            kind: 'idea',
            label: 'What a score means',
            line: 'A score is a reason to look, not a reason to buy.',
            lines: [`${WATCH_SCORE} or more is worth watching, ${STRONG_SCORE} or more is a strong setup.`, 'Lyra never tells you to buy or sell.', 'The decision, and the risk, stay yours.'],
            picture: {
              kind: 'amounts',
              rows: [{ name: 'Worth watching from', value: WATCH_SCORE, text: String(WATCH_SCORE) }, { name: 'Strong setup from', value: STRONG_SCORE, text: String(STRONG_SCORE) }, { name: 'The highest score', value: 100, text: '100' }],
              of: 100,
              label: "Where Lyra's scores change their name",
              caption: "Lyra's score, from 0 to 100",
            },
          },
          {
            kind: 'question',
            line: 'What does it mean when a name shows up with a score of 78?',
            answers: [
              { value: 'look', label: 'Its data fits the setup closely, so it is worth a look', why: 'A high score says the data fits the setup; you still decide.' },
              { value: 'buy', label: 'Lyra says buy it', why: 'Lyra never says buy or sell: it flags names to review.' },
              { value: 'up', label: 'It will go up', why: 'A score reads the data so far; no score can know what happens next.' },
            ],
            right: 'look',
          },
        ],
        learned: 'You know what Lyra does, and what it leaves to you.',
        topic: 'momentum-recovery',
      },
    ],
  },
  {
    id: 'how-markets-fit-together',
    title: 'How markets fit together',
    about: 'What Lyra is studying: the whole economy, read through all its markets.',
    lessons: [
      {
        id: 'the-map',
        title: 'The map',
        minutes: 3,
        cards: [
          {
            kind: 'idea',
            label: 'The idea',
            line: 'Every market is a different view of the same economy.',
            lines: ['Shares, bonds, money, credit, currencies and commodities each price something different.', 'Read together, they tell a fuller story than any one alone.'],
            picture: {
              kind: 'moves',
              rows: [{ name: 'Shares', value: 3 }, { name: 'Copper', value: 5 }, { name: 'Bond prices', value: -2 }, { name: 'Oil', value: 4 }],
              unit: '%',
              label: 'Four markets over one made-up month',
              caption: 'A made-up month',
            },
          },
          {
            kind: 'list',
            label: 'The map',
            line: 'What each market tends to say.',
            rows: [
              { name: 'Shares, by group', line: 'What investors expect from companies, group by group.' },
              { name: 'Bonds and rates', line: 'What lenders want to be paid to lend for years.' },
              { name: 'The money market', line: 'What it costs to borrow for days, weeks and months.' },
              { name: 'Credit', line: 'How much extra riskier borrowers have to pay.' },
              { name: 'Currencies', line: 'Where money wants to sit, country by country.' },
              { name: 'Commodities', line: 'How busy factories, farms and roads are.' },
              { name: 'Volatility', line: 'What people pay to protect against big swings.' },
              { name: 'Positioning', line: 'How crowded one side of a bet has become.' },
            ],
          },
          {
            kind: 'question',
            line: 'Which market shows what it costs to borrow for a few weeks?',
            answers: [
              { value: 'money', label: 'The money market', why: 'Short-term lending, from overnight to about a year, is the money market.' },
              { value: 'bonds', label: 'Bonds', why: 'Bonds are lending for years; the money market is lending for days and weeks.' },
              { value: 'volatility', label: 'Volatility', why: 'Volatility shows what protection against big swings costs.' },
            ],
            right: 'money',
          },
        ],
        learned: 'You know the main markets and what each tends to say.',
      },
      {
        id: 'what-this-study-is-called',
        title: 'What this study is called',
        minutes: 3,
        cards: [
          {
            kind: 'idea',
            label: 'The idea',
            line: 'Reading the whole economy through all its markets is called global macro.',
            lines: ['Macro means the big picture: growth, inflation, interest rates and money.', 'Global means every country and every market at once.'],
          },
          {
            kind: 'idea',
            label: 'And its close partner',
            line: 'How markets move against each other is intermarket analysis.',
            lines: ['It asks whether shares, bonds, currencies and commodities tell the same story.', 'The money market is one part of that picture: short-term lending.', 'Many professional investors read the economy this way.'],
            picture: {
              kind: 'lines',
              lines: [{ name: 'Shares', points: [0, 1, 1.5, 2.5, 3.5, 4] }, { name: 'Bond prices', points: [0, -0.5, -1, -2, -2.5, -3] }],
              unit: '%',
              days: ['Week 1', 'Week 3', 'Week 6'],
              label: 'Two made-up markets from the same start: shares up 4% and bond prices down 3% over six weeks',
              caption: 'Made-up markets',
            },
          },
          {
            kind: 'question',
            line: 'Someone compares shares, bonds and currencies to see if they agree: what is that called?',
            answers: [
              { value: 'intermarket', label: 'Intermarket analysis', why: 'Comparing how markets move against each other is intermarket analysis.' },
              { value: 'money', label: 'The money market', why: 'The money market is short-term lending, one of the markets being compared.' },
              { value: 'one', label: 'Reading one chart', why: 'One chart is one market; this study reads several against each other.' },
            ],
            right: 'intermarket',
          },
        ],
        learned: 'You can say what this study is: global macro, read through intermarket analysis.',
      },
      {
        id: 'speed-and-change-of-speed',
        title: 'Speed and change of speed',
        minutes: 3,
        cards: [
          {
            kind: 'idea',
            label: 'The idea',
            line: 'A market can still rise while its rise slows down.',
            lines: ['How fast it rises is its speed.', 'How fast that speed changes is the change of speed.', 'A rise that keeps slowing is often an early sign a trend is tiring.'],
          },
          {
            kind: 'idea',
            label: 'What it looks like',
            line: 'Still up, but each week adds less.',
            // Read against the transcript on 25 Dec 2026: aletteraday.substack.com/p/letter-300-stan-druckenmiller-and
            lines: [
              'The level keeps climbing while the speed falls.',
              'In 2009, investor Stanley Druckenmiller described using charts built on the rate of change of the rate of change.',
              'Source: his talk with Jeff Feig for traders at Citi, as transcribed by A Letter a Day, read 25 Dec 2026.',
            ],
            picture: {
              kind: 'line',
              points: [100, 104, 107, 109, 110],
              marks: [110, 105, 100],
              days: ['Start', 'Week 2', 'Week 4'],
              label: 'A made-up market still rising, each week adding less: 4, 3, 2, then 1',
              caption: 'A made-up market',
            },
          },
          {
            kind: 'question',
            line: 'A market rose 4%, then 3%, then 2% in three weeks: what is happening?',
            answers: [
              { value: 'slowing', label: 'Still rising, but slowing', why: 'Each week adds less: the speed is falling while the level still climbs.' },
              { value: 'falling', label: 'Falling', why: 'It rose every week; only the size of each rise shrank.' },
              { value: 'faster', label: 'Speeding up', why: 'Speeding up would mean each week adds more, not less.' },
            ],
            right: 'slowing',
          },
        ],
        learned: 'You can tell a rise that is slowing from one that is speeding up.',
      },
      {
        id: 'inside-the-share-market',
        title: 'Inside the share market',
        minutes: 3,
        cards: [
          {
            kind: 'idea',
            label: 'The idea',
            line: 'Some groups of shares tend to do well when the economy grows.',
            lines: ['Builders, factories, banks and shops selling nice-to-haves often move with growth.', 'These are often called cyclical groups.'],
          },
          {
            kind: 'idea',
            label: 'The other side',
            line: 'Other groups are often held when people are worried.',
            lines: ['Power and water, healthcare and everyday food often hold up better in a slowdown.', 'These are often called defensive groups.', 'Which side is leading says something about the mood.'],
            picture: {
              kind: 'moves',
              rows: [{ name: 'Builders', value: -10 }, { name: 'Banks', value: -8 }, { name: 'Food', value: -2 }, { name: 'Power', value: 1 }],
              unit: '%',
              label: 'Four groups of shares in a made-up slowdown',
              caption: 'A made-up slowdown',
            },
          },
          {
            kind: 'question',
            line: 'Defensive groups have done better than cyclical ones for weeks: what might that suggest?',
            answers: [
              { value: 'worried', label: 'People are more worried about growth', why: 'A move toward defensive groups often reflects caution about the economy.' },
              { value: 'faster', label: 'Growth is speeding up', why: 'Faster growth tends to lift cyclical groups more.' },
              { value: 'nothing', label: 'Nothing about the economy', why: 'The mix of groups often reflects what people expect from the economy.' },
            ],
            right: 'worried',
          },
        ],
        learned: 'You can read the mood from which groups are leading.',
      },
      {
        id: 'when-markets-agree',
        title: 'When markets agree, and when they do not',
        minutes: 3,
        cards: [
          {
            kind: 'idea',
            label: 'The idea',
            line: 'One story should show up in several markets.',
            lines: ['If growth is picking up, shares, copper and longer-term rates often rise together.', 'When they agree, the story has more support.'],
          },
          {
            kind: 'idea',
            label: 'When they disagree',
            line: 'A disagreement means something is unresolved.',
            lines: ['Here shares say growth, while copper and bond yields say slowdown.', 'A disagreement is a reason to look closer, not a signal on its own.'],
            picture: {
              kind: 'lines',
              lines: [
                { name: 'Shares', points: [0, 1, 2, 3, 4] },
                { name: 'Copper', points: [0, -0.5, -1, -1.5, -2] },
                { name: 'Bond yields', points: [0, -1.5, -2.5, -3.5, -5] },
              ],
              unit: '%',
              days: ['Week 1', 'Week 3', 'Week 5'],
              label: 'Three made-up markets over one month: shares up 4% while copper falls 2% and bond yields fall 5%',
              caption: 'Made-up markets',
            },
          },
          {
            kind: 'question',
            line: 'Shares reach a new high while copper and bond yields fall: what is the honest read?',
            answers: [
              { value: 'unconfirmed', label: 'The markets disagree, so the story is unconfirmed', why: 'Copper and bonds are not backing the growth story that shares are telling.' },
              { value: 'confirmed', label: 'Growth is confirmed', why: 'Confirmation would need copper and yields to rise too.' },
              { value: 'fall', label: 'Shares are sure to fall soon', why: 'A disagreement can last a long time; it is a question, not a forecast.' },
            ],
            right: 'unconfirmed',
          },
        ],
        learned: 'You can check one story across several markets.',
      },
      {
        id: 'liquidity',
        title: 'Liquidity',
        minutes: 3,
        cards: [
          {
            kind: 'idea',
            label: 'The idea',
            line: 'Liquidity is how much money is easily available to lend and spend.',
            lines: ['Central banks can add money to the system or drain it out.', 'They do it by setting short-term rates and by buying or selling bonds.'],
          },
          {
            kind: 'idea',
            label: 'What it does',
            line: 'More money in the system tends to lift prices; less tends to weigh on them.',
            lines: ['When money is cheap and plentiful, people tend to take more risk.', 'When it is drained, the riskiest assets often feel it first.', 'It is a tide under the market, not a timer.'],
            picture: {
              kind: 'lines',
              lines: [{ name: 'Money in the system', points: [0, 2, 4, 5, 4, 2, 1] }, { name: 'Prices', points: [0, 1, 3, 6, 7, 5, 3] }],
              unit: '%',
              days: ['Year 1', 'Year 2', 'Year 3'],
              label: 'Made-up lines over three years: prices rise after money is added, and fall back after it is drained',
              caption: 'A made-up three years',
            },
          },
          {
            kind: 'question',
            line: 'A central bank is selling bonds and raising short-term rates: what is it doing to liquidity?',
            answers: [
              { value: 'tightening', label: 'Tightening it', why: 'Selling bonds pulls money out, and higher rates make the money left dearer to borrow.' },
              { value: 'adding', label: 'Adding to it', why: 'Adding would look like buying bonds or cutting rates.' },
              { value: 'nothing', label: 'Nothing', why: 'Both moves change how much money there is or what it costs to borrow.' },
            ],
            right: 'tightening',
          },
        ],
        learned: 'You know what central banks adding or draining money does.',
      },
      {
        id: 'the-track-record',
        title: 'The track record',
        minutes: 3,
        cards: [
          {
            kind: 'idea',
            label: 'The idea',
            line: 'A signal only matters if it beats chance.',
            lines: ['Lyra checks each kind of signal against what happened afterwards.', 'When the results are no better than what usually happens, Lyra says so.'],
          },
          {
            kind: 'idea',
            label: 'Why it says so',
            line: '"No better than usual" is an honest answer.',
            lines: ['Many signals in markets do not beat chance for long.', 'Hiding that would make a tool look smarter than it is.', 'Knowing which signals have held up is part of the study.'],
            picture: {
              kind: 'amounts',
              rows: [{ name: 'Rose after the signal', value: 54, text: '54 in 100' }, { name: 'Rose on any day', value: 53, text: '53 in 100' }],
              of: 100,
              label: 'How often a share rose, after a made-up signal and on any day',
              caption: 'A made-up signal',
            },
          },
          {
            kind: 'question',
            line: "A signal's past results match what usually happens anyway: what does Lyra say?",
            answers: [
              { value: 'usual', label: 'No better than usual', why: 'Results that do not beat what usually happens show no edge yet.' },
              { value: 'strong', label: 'A strong signal', why: 'A strong signal would have beaten what usually happens; this one did not.' },
              { value: 'nothing', label: 'Nothing at all', why: 'Lyra says so plainly, because the honest answer is useful too.' },
            ],
            right: 'usual',
          },
        ],
        learned: 'You know why Lyra says when a signal has not beaten chance.',
      },
      {
        id: 'risk-first',
        title: 'Risk first',
        minutes: 3,
        cards: [
          {
            kind: 'idea',
            label: 'The idea',
            line: 'A market check confirms or questions an idea; on its own, it is not a trigger.',
            lines: ['Most ideas start with the business or the economy.', 'The charts across markets then check whether the story holds up.', 'When markets start to disagree, the check can warn early.'],
            picture: {
              kind: 'lines',
              lines: [{ name: 'Shares', points: [0, 2, 3, 4, 5, 6] }, { name: 'Copper', points: [0, 1.5, 2.5, 2, 0, -2] }],
              unit: '%',
              days: ['Week 1', 'Week 3', 'Week 6'],
              label: 'Two made-up markets: they rise together at first, then copper turns down while shares keep rising',
              caption: 'Made-up markets',
            },
          },
          {
            kind: 'idea',
            label: 'A habit from one investor',
            line: 'In a 2009 talk, Stanley Druckenmiller described the same habit.',
            // The same transcript as in Speed and change of speed.
            lines: [
              'He described looking at 272 charts a night: stock groups, commodities, currencies and bond markets, daily, weekly and monthly.',
              'He said most of his ideas started from fundamentals, with the charts as the check, and that he would not invest on a chart alone.',
              'Source: his talk with Jeff Feig for traders at Citi, as transcribed by A Letter a Day, read 25 Dec 2026.',
            ],
          },
          {
            kind: 'question',
            line: 'Several markets start to disagree with an idea already held: on its own, what is that?',
            answers: [
              { value: 'warning', label: 'An early warning to look again', why: 'A market check can question an idea early; on its own it is not a trigger.' },
              { value: 'act', label: 'A signal to act at once', why: 'A check confirms or questions an idea; it does not decide on its own.' },
              { value: 'proof', label: 'Proof the idea was wrong', why: 'Markets can disagree for a while; it is a question to look into, not proof.' },
            ],
            right: 'warning',
          },
        ],
        learned: 'You can use a market check as it is meant: to confirm, question or warn.',
      },
    ],
  },
  {
    id: 'managing-emotions',
    title: 'Managing emotions',
    about: 'Trade with a calm head.',
    lessons: [
      {
        id: 'fear',
        title: 'Fear',
        minutes: 2,
        cards: [
          {
            kind: 'picture',
            picture: {
              kind: 'marked',
              lines: [{ look: 'own', end: true, points: [100, 97, 92, 88, 80, 70, 60, 63, 68, 72, 75, 78] }],
              top: 106,
              bottom: 50,
              grid: [100, 80, 60],
              shade: { from: 6, to: 11, tone: 'positive', level: 60 },
              marks: [{ at: 6, kind: 'sell' }],
              labels: [
                { says: 'Sold here, $60', look: 'tip', side: 'under', at: 6, value: 60 },
                { says: 'Five weeks on, $78', look: 'plain', at: 11, value: 78 },
              ],
              days: ['Week 1', 'Week 12'],
              label: 'A made-up share falls from $100 to $60 by week 7, is sold there, then rises to $78 by week 12',
              caption: 'A made-up share over 12 weeks',
            },
            line: 'Fear is loudest near the low.',
            lines: [
              'A loss tends to hurt more than a gain of the same size feels good.',
              'So the wish to get out is often strongest after most of the fall has happened.',
              'Not every fall recovers, which is why an exit is chosen early.',
            ],
            tryIt: { screen: 'practice', does: 'study a past setup' },
          },
          {
            kind: 'question',
            line: 'A share you hold falls 10% in a day and you feel sick: what helps most?',
            answers: [
              { value: 'plan', label: 'Read the exit you wrote before you went in', why: 'It was chosen while you were calm.' },
              { value: 'new', label: 'Make a new plan right now', why: 'The middle of a fall is the hardest moment to plan well.' },
              { value: 'away', label: 'Stop looking at it for good', why: 'Looking away changes neither the loss nor the plan.' },
            ],
            right: 'plan',
          },
        ],
        learned: 'You can tell fear from a plan.',
      },
      {
        id: 'greed',
        title: 'Greed',
        minutes: 2,
        cards: [
          {
            kind: 'picture',
            picture: {
              kind: 'marked',
              lines: [{ look: 'own', end: true, points: [80, 86, 95, 104, 118, 132, 146, 160, 150, 138, 128, 120] }],
              top: 178,
              bottom: 70,
              grid: [160, 120, 80],
              shade: { from: 7, to: 11, tone: 'negative', level: 160 },
              marks: [{ at: 7, kind: 'buy' }],
              labels: [
                { says: 'Felt safest, $160', look: 'tip', side: 'over', at: 7, value: 160 },
                { says: 'Then $120', look: 'plain', side: 'under', at: 11, value: 120 },
              ],
              days: ['Week 1', 'Week 12'],
              label: 'A made-up share rises from $80 to $160 by week 8, is bought there, then falls back to $120 by week 12',
              caption: 'A made-up share over 12 weeks',
            },
            line: 'The longer it rises, the safer it feels.',
            lines: [
              'By the time it feels certain, much of the rise has happened.',
              'That pull has a name: fear of missing out.',
              'Some rises do keep going, so this is a reason to slow down, not a forecast.',
            ],
            tryIt: { screen: 'watchlist', does: 'open a name and look at its chart first' },
          },
          {
            kind: 'question',
            line: 'A share is up 60% this month and friends keep talking about it: what do you know?',
            answers: [
              { value: 'risen', label: 'It has already risen 60%', why: 'That part is a fact, and it says nothing about next month.' },
              { value: 'rising', label: 'It will keep rising', why: 'A past rise is not a promise of the next one.' },
              { value: 'chance', label: 'This is the only chance', why: 'Other setups will come, so nothing has to be decided today.' },
            ],
            right: 'risen',
          },
        ],
        learned: 'You can spot the pull to chase.',
      },
      {
        id: 'revenge-trades',
        title: 'Revenge trades',
        minutes: 2,
        cards: [
          {
            kind: 'picture',
            picture: {
              kind: 'marked',
              lines: [{ look: 'own', steps: true, points: [500, 1000, 2000, 2000] }],
              top: 2600,
              bottom: 0,
              grid: [500, 1000, 2000],
              marks: [{ at: 1, value: 500, kind: 'results' }, { at: 2, value: 1000, kind: 'results' }],
              markName: 'A loss',
              labels: [
                { says: '$500', look: 'tip', side: 'over', at: 0.5, value: 500 },
                { says: '$1,000', look: 'tip', side: 'over', at: 1.5, value: 1000 },
                { says: '$2,000', look: 'tip', side: 'over', at: 2.5, value: 2000 },
              ],
              days: ['Morning', 'Close'],
              label: 'Trade size through one made-up day: $500, then $1,000 after a loss, then $2,000 after another loss',
              caption: 'A made-up day',
            },
            line: 'Each trade gets bigger.',
            lines: [
              'A loss stings, and the urge is to win it back, fast.',
              'That urge has a name: a revenge trade.',
              'Bigger size, less thought.',
              'One bad day becomes a bad month.',
            ],
            tryIt: { screen: 'trades', does: "compare a trade's amount with the one under it" },
          },
          {
            kind: 'question',
            line: 'You just took a loss: what helps most?',
            answers: [
              { value: 'pause', label: 'Step away for an hour', why: 'A pause breaks the urge, and the market will be there later.' },
              { value: 'double', label: 'Double the next trade', why: 'A bigger trade right after a loss is the revenge trade itself.' },
              { value: 'faster', label: 'Find a faster-moving share', why: 'A faster share can lose faster too, and the urge is still there.' },
            ],
            right: 'pause',
          },
        ],
        learned: 'You can spot a revenge trade before you make it.',
      },
      {
        id: 'sitting-on-your-hands',
        title: 'Sitting on your hands',
        minutes: 2,
        cards: [
          {
            kind: 'picture',
            picture: {
              kind: 'marked',
              lines: [
                { look: 'up', points: [10000, 10150, 10050, 10300, 10250, 10450, 10400, 10600, 10700, 10650, 10850, 11000] },
                // The same share, less $2,000 of fees spread evenly over the year.
                { look: 'own', points: [10000, 9968, 9686, 9755, 9523, 9541, 9309, 9327, 9245, 9014, 9032, 9000] },
              ],
              top: 11600,
              bottom: 7600,
              grid: [11000, 10000, 9000],
              shade: { from: 0, to: 11, tone: 'negative', line: 1 },
              labels: [
                { says: 'Left alone, $11,000', look: 'plain', at: 11, value: 11000 },
                { says: 'Fees, $2,000', look: 'tip', side: 'over', at: 10, value: 9240 },
                { says: 'Traded 200 times, $9,000', look: 'plain', side: 'under', at: 11, value: 9000 },
              ],
              days: ['Jan', 'Dec'],
              label: 'One made-up share over a year, from $10,000: left alone it ends at $11,000, and traded 200 times it ends at $9,000, with $2,000 gone in fees',
              caption: 'A made-up year, $10,000 put in',
            },
            line: 'More trades, more fees.',
            lines: [
              'Doing nothing is a choice, and often a good one.',
              'Many days have no setup that fits your plan.',
              'Say each trade costs $10, a made-up fee, and the trades neither win nor lose.',
              'Two hundred trades cost $2,000.',
            ],
            tryIt: { screen: 'paper-bot', does: 'read its fees line' },
          },
          {
            kind: 'question',
            line: 'Nothing on your list fits your plan today: what is the move?',
            answers: [
              { value: 'wait', label: 'Wait', why: 'No setup means no trade, and waiting costs no fee.' },
              { value: 'closest', label: 'Pick the closest one', why: 'Close to the plan is not the plan.' },
              { value: 'loosen', label: 'Loosen the plan', why: 'A plan changed to fit the day is not a plan.' },
            ],
            right: 'wait',
          },
        ],
        learned: 'You can count waiting as a decision.',
      },
      {
        id: 'size-so-you-can-sleep',
        title: 'Size so you can sleep',
        minutes: 2,
        cards: [
          {
            kind: 'picture',
            picture: {
              kind: 'amounts',
              rows: [
                { name: '$1,000 put in', value: 100, text: 'down $100', tone: 'negative' },
                { name: '$5,000 put in', value: 500, text: 'down $500', tone: 'negative' },
                { name: '$20,000 put in', value: 2000, text: 'down $2,000', tone: 'negative' },
              ],
              of: 2000,
              label: 'What the same 10% fall takes from three made-up amounts',
              caption: 'Made-up amounts',
            },
            line: 'The same 10% fall, three amounts.',
            lines: [
              'The share did the same thing each time.',
              'Only the amount put in changed the loss.',
              'If it keeps you awake, it may be too big.',
              'An amount you can live with makes it easier to keep to your plan.',
            ],
            tryIt: { screen: 'calculators', does: 'position size' },
          },
          {
            kind: 'question',
            line: 'You check one holding ten times a day and cannot relax: what might that be telling you?',
            answers: [
              { value: 'amount', label: 'The amount is too big for you', why: 'Worry is often about the size, not about the share.' },
              { value: 'fall', label: 'The share is about to fall', why: 'Your mood cannot see what a price will do next.' },
              { value: 'prices', label: 'You need faster prices', why: 'Looking more often tends to feed the worry.' },
            ],
            right: 'amount',
          },
        ],
        learned: 'You can judge an amount by how calmly you can hold it.',
        topic: 'position-sizing',
      },
    ],
  },
  {
    // learn-lessons-markets-1-5-c-v3.html, then learn-lessons-markets-6-10-b-v3.html. Lyra's own words. A figure here is either worked in this file or was read at
    // its publisher (learn-lessons-markets-figures-check-2026-12-25.md), and its caption names the source and the day.
    id: 'how-markets-behave',
    title: 'How markets behave',
    about: 'What falls, forecasts and fees have done, and what that does not promise.',
    lessons: [
      {
        id: 'corrections-are-normal',
        title: 'Corrections are normal',
        minutes: 2,
        cards: [
          {
            kind: 'picture',
            picture: {
              kind: 'sketch',
              label: 'An American index that rises over decades with many falls of ten percent or more along the way',
              caption: 'A made-up line, not the real index, and no count is shown: none could be read at an index provider',
              size: [256, 126],
              parts: [
                { line: '28,106 250,106', ink: 'rule' },
                { line: '28,100 44,92 52,98 70,84 80,91 100,72 112,80 130,62 140,71 162,50 174,60 196,38 206,47 228,26 236,33 250,20', ink: 'ink', thick: 2.5 },
                { dot: [52, 98], ink: 'two', size: 3.5 },
                { dot: [80, 91], ink: 'two', size: 3.5 },
                { dot: [112, 80], ink: 'two', size: 3.5 },
                { dot: [140, 71], ink: 'two', size: 3.5 },
                { dot: [174, 60], ink: 'two', size: 3.5 },
                { dot: [206, 47], ink: 'two', size: 3.5 },
                { dot: [236, 33], ink: 'two', size: 3.5 },
                { says: 'Decades ago', at: [28, 120], look: 'quiet' },
                { says: 'Today', at: [250, 120], lean: 'end', look: 'quiet' },
              ],
              keys: [{ name: 'A fall of 10% or more', slot: 1 }],
            },
            line: 'On the American index, a 10% fall is routine.',
            lines: [
              'A correction is a fall of 10% or more from a peak.',
              'The American index has had many, and how many depends on how you count, so a count always comes with its rule.',
              'Some stop there and some go on to fall 20% or more.',
              "Other indexes, such as Japan's, and single shares have behaved differently.",
            ],
            tryIt: { screen: 'charts', does: 'an index, at its longest period', group: 'research' },
          },
          {
            kind: 'question',
            line: 'The American index is 10% below its peak: what does its history say?',
            answers: [
              { value: 'routine', label: 'It has happened many times', why: 'Falls this size are routine on the American index.' },
              { value: 'crash', label: 'A crash is coming', why: 'Some falls of 10% go further and some stop there.' },
              { value: 'month', label: 'It will be back next month', why: 'History gives no date for the turn.' },
            ],
            right: 'routine',
          },
        ],
        learned: 'You can see a 10% fall as routine, not rare.',
      },
      {
        id: 'bear-markets-end',
        title: 'Bear markets end',
        minutes: 2,
        cards: [
          {
            kind: 'picture',
            picture: {
              kind: 'sketch',
              label: 'An American index that falls well below its old peak, then climbs back above it',
              caption: 'The line is a made-up shape; 27 since 1928, average loss 35%, average length 9.6 months: Hartford Funds, citing Ned Davis Research, 2025, read 25 Dec 2026',
              size: [256, 154],
              parts: [
                { shape: '90,40 104,60 120,84 140,104 160,90 180,70 200,52 215,40', fill: 'two', faint: 0.14 },
                { line: '28,40 250,40', ink: 'rule', dash: '4 3' },
                { line: '28,80 50,66 70,54 90,40 104,60 120,84 140,104 160,90 180,70 200,52 215,40 232,32 250,22', ink: 'ink', thick: 2.5 },
                { dot: [90, 40], ink: 'ink', size: 4.5 },
                { dot: [215, 40], ink: 'one', size: 4.5 },
                { says: 'Old peak', at: [28, 34] },
                { says: 'Average loss 35%,', at: [152, 126], lean: 'middle' },
                { says: 'over 9.6 months', at: [152, 140], lean: 'middle' },
                { says: 'Back above it', at: [250, 14], lean: 'end' },
                { line: '28,150 250,150', ink: 'rule' },
              ],
            },
            line: 'So far, the American index has passed every old peak.',
            lines: [
              'A bear market is a fall of 20% or more.',
              'Hartford Funds counts 27 on the American index since 1928.',
              'That is the American index only.',
              "Japan's index took decades to regain its old peak, and single shares often never recover.",
              'Past recoveries do not promise the next.',
            ],
            tryIt: { screen: 'portfolio', does: 'how far down from the top', group: 'desk' },
          },
          {
            kind: 'question',
            line: 'A broad American index is 25% below its peak: which is true?',
            answers: [
              { value: 'so-far', label: 'It has recovered from every such fall so far', why: 'So far is not a promise, and some took years.' },
              { value: 'always', label: 'Every market always comes back', why: "Japan's index took decades, and many single shares never did." },
              { value: 'year', label: 'It will be back within a year', why: 'History sets no date.' },
            ],
            right: 'so-far',
          },
        ],
        learned: 'You know what "it comes back" covers, and what it does not.',
      },
      {
        id: 'nobody-can-call-it',
        title: 'Nobody can call it',
        minutes: 2,
        cards: [
          {
            kind: 'picture',
            picture: {
              kind: 'sketch',
              label: 'A price line up to today, then three dashed paths that go different ways: each is a forecast, and none has happened yet',
              caption: 'A made-up line and made-up forecasts, and no study is quoted',
              size: [256, 170],
              parts: [
                { line: '28,150 250,150', ink: 'rule' },
                { line: '140,10 140,150', ink: 'rule', dash: '4 3' },
                { line: '28,96 48,88 66,92 86,76 104,80 124,64 140,70', ink: 'ink', thick: 2.5 },
                { line: '140,70 196,41 250,24', ink: 'one', thick: 2, dash: '5 4' },
                { line: '140,70 196,70 250,70', ink: 'quiet', thick: 2, dash: '5 4' },
                { line: '140,70 196,102 250,122', ink: 'two', thick: 2, dash: '5 4' },
                { dot: [140, 70], ink: 'ink', size: 4.5 },
                { says: 'Today', at: [134, 22], lean: 'end' },
                { says: 'One forecast', at: [250, 12], lean: 'end' },
                { says: 'Another', at: [250, 140], lean: 'end' },
                { says: 'So far', at: [28, 166], look: 'quiet' },
                { says: 'Not seen yet', at: [250, 166], lean: 'end', look: 'quiet' },
              ],
            },
            line: 'A forecast is a guess about days nobody has seen.',
            lines: [
              'However confident it sounds, a call about next month is still a guess.',
              'Some come true by chance, and those are the ones people remember.',
              'A plan does not need the call.',
              'It says what you will do if prices rise, and what you will do if they fall.',
            ],
            tryIt: { screen: 'track-record', does: '', group: 'practice' },
          },
          {
            kind: 'question',
            line: 'A commentator says a crash is coming this year: what do you know?',
            answers: [
              { value: 'guess', label: 'It is a guess, however confident', why: 'Some calls land by chance, and many do not.' },
              { value: 'will', label: 'It will happen', why: 'A confident forecast is still a forecast.' },
              { value: 'cannot', label: 'It cannot happen', why: "Falls are routine, on no one's schedule." },
            ],
            right: 'guess',
          },
        ],
        learned: 'You can tell a plan from a forecast.',
      },
      {
        id: 'the-cost-of-sitting-out',
        title: 'The cost of sitting out',
        minutes: 2,
        cards: [
          {
            kind: 'picture',
            picture: {
              kind: 'sketch',
              label: 'Ten thousand dollars in the American index from 2006 to 2025: staying in ended at 80,619 dollars, missing the ten best days at 35,866 dollars, and missing the ten worst days would have ended higher',
              caption: '$10,000 in the American index with dividends put back in, 2 Jan 2006 to 31 Dec 2025, before fees: JPMorgan Asset Management, Guide to Retirement 2026, read 25 Dec 2026; the third bar is a made-up shape with no figure',
              size: [256, 182],
              parts: [
                { box: [52, 50, 56, 100], round: 4, fill: 'one' },
                { box: [120, 105.5, 56, 44.5], round: 4, fill: 'two' },
                { line: '188,24 244,24 244,150 188,150 188,24', ink: 'quiet', thick: 1.5, dash: '4 3' },
                { line: '46,137.6 250,137.6', ink: 'rule', dash: '4 3' },
                { says: '$10,000', at: [0, 141.6], look: 'quiet' },
                { line: '46,150 250,150', ink: 'rule' },
                { says: '$80,619', at: [80, 44], lean: 'middle' },
                { says: '$35,866', at: [148, 99.5], lean: 'middle' },
                { says: 'Higher', at: [216, 18], lean: 'middle' },
                { says: 'Stayed', at: [80, 164], lean: 'middle', look: 'quiet' },
                { says: 'in', at: [80, 177], lean: 'middle', look: 'quiet' },
                { says: 'Missed', at: [148, 164], lean: 'middle', look: 'quiet' },
                { says: '10 best', at: [148, 177], lean: 'middle', look: 'quiet' },
                { says: 'Missed', at: [216, 164], lean: 'middle', look: 'quiet' },
                { says: '10 worst', at: [216, 177], lean: 'middle', look: 'quiet' },
              ],
            },
            line: 'The best days and the worst days sit together.',
            lines: [
              'Missing the 10 best days more than halved the result.',
              'Missing the 10 worst instead would have left more, not less.',
              '6 of the 10 best fell within two weeks of the 10 worst, so stepping out of one often means missing the other.',
            ],
            tryIt: { says: 'Lyra has no screen that shows this' },
          },
          {
            kind: 'question',
            line: 'You step out of the market to dodge a bad week: what is the catch?',
            answers: [
              { value: 'together', label: 'The best days come near the worst', why: 'Stepping out of one often means missing the other.' },
              { value: 'none', label: 'There is none', why: 'You would also need to know when to come back.' },
              { value: 'never', label: 'Bad weeks never recover', why: 'On the American index they have so far, which is not a promise.' },
            ],
            right: 'together',
          },
        ],
        learned: 'You can see both sides of sitting out.',
      },
      {
        id: 'fees-compound-against-you',
        title: 'Fees compound against you',
        minutes: 2,
        cards: [
          {
            kind: 'picture',
            picture: {
              kind: 'sketch',
              label: `One hundred thousand dollars over 30 years at eight percent before fees: with a one percent fee it ends at ${dollars(FEE_ONE)}, with two percent ${dollars(FEE_TWO)}, with three percent ${dollars(FEE_THREE)}`,
              caption: 'A made-up example worked here: $100,000 growing 8% a year less the fee, compounded yearly for 30 years, and no real fund',
              size: [256, 170],
              parts: [
                { line: '28,150 160,150', ink: 'rule' },
                { line: feeLine(0.03), ink: 'ink', thick: 2.5 },
                { line: feeLine(0.02), ink: 'two', thick: 2.5 },
                { line: feeLine(0.01), ink: 'one', thick: 2.5 },
                // Each line's fee and where it ends, beside the line's end.
                { says: `1%: ${dollars(FEE_ONE)}`, at: [166, 30.7] },
                { says: `2%: ${dollars(FEE_TWO)}`, at: [166, 60.7] },
                { says: `3%: ${dollars(FEE_THREE)}`, at: [166, 83.8] },
                { says: `Today: ${dollars(FEE_START)}`, at: [28, 166], look: 'quiet' },
                { says: '30 years', at: [164, 166], lean: 'middle', look: 'quiet' },
              ],
              note: ['Each line is the same money under a different yearly fee.'],
            },
            line: 'A small yearly fee takes a large share.',
            lines: [
              'The fee comes off every year, and so does everything it would have grown into.',
              `Going from 1% to 2% costs ${dollars(FEE_ONE - FEE_TWO)} here; to 3%, ${dollars(FEE_ONE - FEE_THREE)}.`,
              'The 8% is an assumption to show the sum, not a forecast.',
              'Real fees vary, and each fund publishes its own.',
            ],
            tryIt: { screen: 'compound', does: 'try 7%, then 5%', group: 'desk' },
          },
          {
            kind: 'question',
            line: 'Two funds hold the same things and one charges 1% more a year: what happens after 30 years?',
            answers: [
              { value: 'ahead', label: 'The cheaper one ends well ahead', why: 'The fee comes off every year, and so does its growth.' },
              { value: 'one', label: 'They end about 1% apart', why: '1% a year compounds to far more than 1%.' },
              { value: 'dearer', label: 'The dearer one does better', why: 'Holding the same things, a higher fee only takes more.' },
            ],
            right: 'ahead',
          },
        ],
        learned: 'You can turn a yearly fee into a 30-year cost.',
      },
      {
        id: 'active-or-index',
        title: 'Active or index',
        minutes: 2,
        cards: [
          {
            kind: 'picture',
            picture: {
              kind: 'sketch',
              label: 'A line for the index, with a few dots above it for funds that beat it and most dots below it for funds that trailed it',
              // "Most" is said, never counted: no scorecard of funds could be read at its publisher.
              caption: 'Made-up dots that show the shape, not a count, and no study is quoted',
              size: [256, 168],
              parts: [
                { line: '0,51 256,51', ink: 'ink', thick: 1.5 },
                ...FUNDS_AHEAD.map((dot): SketchPart => ({ dot, ink: 'one', size: 5.5 })),
                ...FUNDS_BEHIND.map((dot): SketchPart => ({ dot, ink: 'quiet', size: 5.5 })),
                { says: 'Beat it', at: [0, 24], look: 'one' },
                { says: 'The index', at: [0, 45] },
                { says: 'Trailed it', at: [0, 109], look: 'quiet' },
                { says: 'Each dot is a fund, after its fees', at: [0, 162], look: 'quiet' },
              ],
            },
            line: 'Most funds that pick shares trail the index they try to beat.',
            lines: [
              'An index fund holds every share in its index.',
              'A fund that picks shares usually charges more, so it has to win by that extra just to draw level.',
              'Some kinds of fund do better, and no past result says which fund will.',
            ],
            tryIt: { screen: 'track-record', does: 'your pretend trades beside an index fund', group: 'practice' },
          },
          {
            kind: 'question',
            line: 'Before its fee, a fund matched the index: where does it end after the fee?',
            answers: [
              { value: 'above', label: 'Above the index', why: 'It would have to win by more than its fee, and this one only matched.' },
              { value: 'level', label: 'Level with the index', why: 'Only a free fund would stay level.' },
              { value: 'below', label: 'Below the index', why: 'Matching is not enough once a fee comes off.' },
            ],
            right: 'below',
          },
        ],
        learned: 'You can say why matching the index is not enough.',
      },
      {
        id: 'who-gives-you-advice',
        title: 'Who gives you advice',
        minutes: 2,
        cards: [
          {
            kind: 'picture',
            picture: {
              kind: 'sketch',
              label: "Two lanes: in the first you pay the adviser and you follow the advice, and in the second a product's maker pays the adviser and you follow the advice",
              caption: 'Made-up lanes; the rules are from Moneysmart, updated 23 Dec 2026, read 25 Dec 2026, and Lyra is not a financial adviser',
              size: [256, 118],
              parts: [
                { says: 'Pays', at: [34, 12], lean: 'middle', look: 'quiet' },
                { says: 'Advises', at: [128, 12], lean: 'middle', look: 'quiet' },
                { says: 'Follows', at: [222, 12], lean: 'middle', look: 'quiet' },
                ...adviceLane(22, 'You'),
                ...adviceLane(74, 'Maker'),
              ],
            },
            line: 'Ask who pays the person advising you.',
            lines: [
              'In Australia, advisers may still be paid commission on some insurance.',
              'The Financial Services Guide lists fees and any links to product makers.',
              'The financial advisers register shows who is registered.',
            ],
            tryIt: { screen: 'disclaimer', does: 'what Lyra is, and is not', group: 'practice' },
          },
          {
            kind: 'question',
            line: 'Which way of paying an adviser can favour one product?',
            answers: [
              { value: 'set', label: 'You pay a set fee', why: 'The pay is the same whichever product you pick.' },
              { value: 'yearly', label: 'You pay a yearly percent', why: 'The percent is the same whichever product you pick.' },
              { value: 'maker', label: 'The maker pays for each sale', why: 'That is a reason to ask, not proof of bad advice.' },
            ],
            right: 'maker',
          },
        ],
        learned: 'You can ask who pays for the advice you get.',
      },
      {
        id: 'four-rules-that-last',
        title: 'Four rules that last',
        minutes: 2,
        cards: [
          {
            kind: 'picture',
            picture: {
              kind: 'sketch',
              label: `A curve of the gain a loss needs to get back: ${LOSSES.map((loss) => `lose ${percent(loss)}, need ${percent(gainNeeded(loss))}`).join('; ')}`,
              caption: 'Sums worked here on made-up money, and Lyra is not a tax or financial adviser',
              size: [256, 176],
              parts: [
                { line: '0,140 256,140', ink: 'rule' },
                { line: LOSS_CURVE, ink: 'one', thick: 2.5 },
                ...LOSSES.map((loss): SketchPart => ({ dot: lossSpot(loss), ink: 'ink' })),
                { says: lossWords(0.2), at: [56, 156] },
                { says: lossWords(0.5), at: [148, 98], lean: 'end' },
                { says: lossWords(0.75), at: [226, 44], lean: 'end' },
                { says: 'No loss', at: [0, 173], look: 'quiet' },
                { says: '80% lost', at: [256, 173], lean: 'end', look: 'quiet' },
              ],
            },
            line: 'A loss needs a bigger gain to get back.',
            lines: ['Rule one: protect what you have.'],
            rows: [
              {
                name: 'Risk $1 to make $5',
                second: 'Miss four, win one: still $1 ahead.',
                // Four losses of 1 and one gain of 5, to one scale.
                art: { size: [52, 44], parts: [...[2, 12, 22, 32].map((x): SketchPart => ({ box: [x, 34, 7, 6.4], round: 1.5, fill: 'negative' })), { box: [42, 2, 7, 32], round: 1.5, fill: 'positive' }, { line: '0,34 52,34', ink: 'rule' }] },
              },
              {
                // No rate and no date: neither is on the list of figures checked at their publisher.
                name: 'Count the tax',
                second: 'What is left after tax is the real gain.',
                art: { size: [52, 44], parts: [{ box: [6, 3, 40, 24], round: 1.5, fill: 'positive' }, { box: [6, 30, 40, 11], round: 1.5, fill: 'quiet' }] },
              },
              {
                name: 'Spread it',
                second: 'Across assets, countries and time.',
                art: { size: [52, 44], parts: (['one', 'two', 'accent', 'quiet', 'ink', 'one', 'two', 'accent', 'quiet'] as const).map((fill, place): SketchPart => ({ box: [6 + 14 * (place % 3), 2 + 14 * Math.floor(place / 3), 12, 12], round: 1.5, fill })) },
              },
            ],
            tryIt: { screen: 'position-size', does: '', group: 'practice' },
          },
          {
            kind: 'question',
            line: 'A share halved: what rise takes it back to where it began?',
            answers: [
              { value: 'half', label: '50%', why: 'Half as much again leaves it at three quarters.' },
              { value: 'more', label: '75%', why: 'That still leaves it an eighth short.' },
              { value: 'double', label: '100%', why: 'Doubling only undoes a halving.' },
            ],
            right: 'double',
          },
        ],
        learned: 'You can work out the gain a loss needs.',
      },
      {
        id: 'the-plan-for-a-fall',
        title: 'The plan for a fall',
        minutes: 2,
        cards: [
          {
            kind: 'picture',
            picture: {
              kind: 'sketch',
              label: 'A price over three years that falls by a third, past a line 20 percent down, and climbs back, with a plan written on the first day, money added at even steps and the mix put back once a year',
              caption: 'A made-up price, not a forecast and not advice',
              size: [256, 152],
              parts: [
                { line: '6,132 250,132', ink: 'rule' },
                { line: '6,89.7 250,89.7', ink: 'rule', dash: '4 3' },
                { line: '6,61.7 6,8', ink: 'ink', thick: 1.5 },
                { line: '6,61.7 46.7,45.4 80.7,78.3 114.3,119.4 155.1,102.9 195.8,76.2 250,53.5', ink: 'ink', thick: 2.5 },
                { dot: [6, 61.7], ink: 'ink', size: 5.5 },
                ...([[26.3, 53.5], [46.7, 45.4], [67, 65.1], [107.7, 111.2], [128, 114], [148.3, 105.7], [189, 80.6], [209.3, 70.6], [229.7, 62]] as Array<[number, number]>).map((dot): SketchPart => ({ dot, ink: 'one' })),
                { shape: '81.3,86.5 87.3,80.5 93.3,86.5 87.3,92.5', fill: 'two' },
                { shape: '162.7,94.1 168.7,88.1 174.7,94.1 168.7,100.1', fill: 'two' },
                { shape: '244,53.5 250,47.5 256,53.5 250,59.5', fill: 'two' },
                { says: 'Plan written', at: [14, 17] },
                { says: '20% down', at: [0, 105], look: 'quiet' },
                { says: 'Year 1', at: [0, 148], look: 'quiet' },
                { says: 'Year 3', at: [256, 148], lean: 'end', look: 'quiet' },
              ],
              keys: [{ name: 'Money added', slot: 0 }, { name: 'Mix put back', slot: 1 }],
            },
            line: 'The plan for a fall is written before the fall.',
            lines: [
              'It sets your mix, your cash for near spending, and when to put the mix back.',
              'A fall of 20% or more is a bear market.',
              "No index is sure to recover, and Japan's took decades.",
            ],
            tryIt: { screen: 'averaging', does: '', group: 'practice' },
          },
          {
            kind: 'question',
            line: 'The plan adds the same money at every step: who kept to it when prices fell by a third?',
            answers: [
              { value: 'kept', label: 'The one who added at every step', why: 'The money went in through the fall, as written.' },
              { value: 'stopped', label: 'The one who stopped in the fall', why: 'Stopping was not in the plan.' },
              { value: 'left', label: 'The one who sold near the low', why: 'Now they also have to guess when to return.' },
            ],
            right: 'kept',
          },
        ],
        learned: 'You know what a plan for a fall holds.',
      },
      {
        id: 'your-brain-is-the-risk',
        title: 'Your brain is the risk',
        minutes: 2,
        cards: [
          {
            kind: 'picture',
            picture: {
              kind: 'sketch',
              label: 'One share through two windows: down 12 percent over three months, and up 166 percent over ten years, with those three months a thin strip at the end',
              caption: 'One made-up share in both pictures',
              size: [256, 158],
              parts: [
                { line: '0,100 118,100', ink: 'rule' },
                { line: '138,100 256,100', ink: 'rule' },
                { line: '0,7.7 9.2,14.9 18.5,14.6 27.7,26.8 37,35.1 46.2,45.8 55.4,44.9 64.6,52.2 73.8,63.2 83,68.9 92.3,71.3 101.5,73.8 110.8,81.6 120,90.2', ink: 'negative', thick: 2 },
                { box: [253, 0, 3, 100], fill: 'negative', faint: 0.35 },
                { line: '136,90 137.8,89.7 139.7,88.6 141.5,88 143.4,87.7 145.2,86.8 147,86.6 149,83.6 150.8,80 152.6,79.6 154.5,72.8 156.3,68.3 158.2,62 160,55.9 161.8,55.9 163.7,54.2 165.5,45.3 167.4,45.1 169.2,40.2 171,40.6 173,37.4 174.8,36.8 176.6,39.8 178.5,45.3 180.3,42 182.2,37.2 184,42 185.8,39.8 187.7,40.5 189.5,41.9 191.4,40.5 193.2,39.6 195,36.4 197,43 198.8,43.3 200.6,47.6 202.5,47.4 204.3,46.7 206.2,44.7 208,43.3 209.8,46.8 211.7,46.9 213.5,40 215.4,42.3 217.2,39.4 219,40.3 221,37.7 222.8,33.8 224.6,32.7 226.5,21.8 228.3,20.6 230.2,27.4 232,14.3 233.8,9.4 235.7,12.8 237.5,16.4 239.4,20 241.2,12.7 243,16.2 245,15.1 246.8,22 248.6,20.4 250.5,25.4 252.3,23 254.2,33.1 256,39.2', ink: 'one', thick: 2 },
                { says: 'What you feel', at: [0, 117], look: 'quiet' },
                { says: '-12%', at: [0, 138], look: 'large', tone: 'negative' },
                { says: 'in 3 months', at: [0, 154], look: 'quiet' },
                { says: 'What happened', at: [138, 117], look: 'quiet' },
                { says: '+166%', at: [138, 138], look: 'large', tone: 'positive' },
                { says: 'in 10 years', at: [138, 154], look: 'quiet' },
              ],
            },
            line: 'The risk you control is your own reaction.',
            lines: ['Six habits, and the usual counter to each:'],
            rows: [
              { name: 'Recency', second: 'Keep to your mix' },
              { name: 'Fear of loss', second: 'Write the plan first' },
              { name: 'Greed', second: 'Think in decades' },
              { name: 'Overconfidence', second: 'Start from the index' },
              { name: 'Home bias', second: 'Look past one country' },
              { name: 'Seeking agreement', second: 'Ask who disagrees' },
            ],
            tryIt: { screen: 'plan-a-trade', does: 'write it before you go in', group: 'practice' },
          },
          {
            kind: 'question',
            line: 'Which habit lets the latest stretch stand for the whole?',
            answers: [
              { value: 'home', label: 'Home bias', why: 'That is holding nearly everything in one country.' },
              { value: 'loss', label: 'Fear of loss', why: 'That is when losing $100 feels bigger than winning it.' },
              { value: 'recency', label: 'Recency', why: 'Three bad months are a thin strip of ten years.' },
            ],
            right: 'recency',
          },
        ],
        learned: 'You can name six habits and a counter for each.',
      },
    ],
  },
  {
    id: 'reading-a-chart',
    title: 'Reading a chart',
    about: 'What is drawn on the price.',
    lessons: [
      {
        id: 'trend',
        title: 'Trend',
        minutes: 2,
        cards: [
          {
            kind: 'picture',
            picture: {
              kind: 'marked',
              lines: [
                { look: 'up', points: [42, 45, 44, 47, 50, 48, 46, 49, 53, 56, 54, 52, 55, 59, 62, 60, 58, 61, 65, 68] },
                { look: 'dashed', points: [40.5, 42, 42.2, 43, 44.1, 44.5, 45.2, 45.8, 47.3, 48.8, 49.5, 50.2, 51.7, 53.3, 54.8, 55.5, 56.2, 57.7, 59.3, 60.9] },
              ],
              top: 74,
              bottom: 36,
              grid: [70, 55, 40],
              marks: [{ at: 11, kind: 'dividend' }],
              labels: [
                { says: 'Back near its average', look: 'tip', side: 'over', at: 11, value: 52 },
                { says: 'Price', look: 'plain', at: 19, value: 68 },
                { says: 'Average', look: 'plain', side: 'under', at: 2, value: 42.2 },
              ],
              days: ['Jan', 'Mar', 'May'],
              label: 'A made-up price rises from January to May, staying above its dashed average and coming back near it in March',
              caption: 'MSFT · made-up figures',
            },
            line: 'Above a rising average, the trend is up.',
            lines: [
              'A moving average is the average price over recent days.',
              'Common lengths are 20, 50 and 200 days.',
              'Below a falling average, the trend is down.',
              'An average looks backwards, so it turns late.',
            ],
            tryIt: { screen: 'radar', does: 'filter to Above its 200-day average' },
          },
          {
            kind: 'question',
            line: 'The price is above its 200-day average and that average is rising: what does that say?',
            answers: [
              { value: 'up', label: 'The long-term trend has been up', why: 'The price and its average agree on the direction so far.' },
              { value: 'tomorrow', label: 'The price will rise tomorrow', why: 'An average describes the past, not tomorrow.' },
              { value: 'cheap', label: 'The share is cheap', why: 'A trend says which way, not whether the price is low.' },
            ],
            right: 'up',
          },
        ],
        learned: 'You can read a trend from an average.',
        topic: 'moving-averages',
      },
      {
        id: 'moving-averages',
        title: 'Moving averages',
        minutes: 2,
        cards: [
          {
            kind: 'picture',
            picture: {
              kind: 'sketch',
              ...MOVING_AVERAGES_PICTURE,
              label: 'A made-up price falls, then rises, over a year: its 20-day average turns first, then the 50-day, and the 50-day crosses above the 200-day long after the low',
              caption: 'AAPL · made-up figures over a year',
            },
            line: 'A short average turns first, and a long one turns last.',
            lines: [
              'Each line is the average close over that many days.',
              'Trend has one average; these are the three most used.',
              'The 50 crossing above the 200 is called a golden cross.',
              'Here it came 86 trading days after the low, with the price already up 29%.',
              'In a flat market, crosses come and go.',
            ],
            tryIt: { screen: 'nvidia-more', does: 'price against its 20, 50 and 200-day averages' },
          },
          {
            kind: 'question',
            line: 'Tap the chart where the 50-day average has crossed above the 200-day.',
            answers: [
              { value: 'under', label: 'The 50-day starts below and ends below, closer', why: 'The 50 is getting closer to the 200, but it is still under it.', picture: { kind: 'sketch', ...AVERAGES_CHECK.under, label: 'The 50-day line starts below the 200-day line and ends below it, closer', caption: 'Made-up shares over the same year' }, shows: { kind: 'sketch', ...AVERAGES_MISTAKES.under, label: 'Your pick again: the 50-day line gets closer to the 200-day line and is still under it', caption: 'A made-up share over a year' } },
              { value: 'below', label: 'The 50-day starts above and ends below', why: 'Here the 50 crossed below the 200, so look for a 50 that ends on top.', picture: { kind: 'sketch', ...AVERAGES_CHECK.below, label: 'The 50-day line starts above the 200-day line and ends below it', caption: 'Made-up shares over the same year' }, shows: { kind: 'sketch', ...AVERAGES_MISTAKES.below, label: 'Your pick again: the 50-day line crosses below the 200-day line', caption: 'A made-up share over a year' } },
              { value: 'above', label: 'The 50-day starts below and ends above', why: 'Averages turn late, so the cross comes after much of the move.', picture: { kind: 'sketch', ...AVERAGES_CHECK.above, label: 'The 50-day line starts below the 200-day line and ends above it', caption: 'Made-up shares over the same year' } },
            ],
            right: 'above',
          },
        ],
        learned: 'You can read the 20, 50 and 200-day averages, and you know a cross is late.',
        topic: 'moving-averages',
      },
      {
        id: 'support-and-resistance',
        title: 'Support and resistance',
        minutes: 2,
        cards: [
          {
            kind: 'picture',
            picture: {
              kind: 'marked',
              lines: [{ look: 'own', points: [50, 56, 60, 57, 50, 44, 40, 45, 52, 58, 60, 55, 47, 40, 44, 51, 57, 60, 54, 46, 40, 45, 51] }],
              top: 68,
              bottom: 32,
              levels: [60, 40],
              marks: [{ at: 6, kind: 'dividend' }, { at: 13, kind: 'dividend' }, { at: 20, kind: 'dividend' }],
              labels: [
                { says: 'Resistance, $60', look: 'plain', at: 0, value: 60 },
                { says: 'Support, $40', look: 'plain', side: 'under', at: 0, value: 40 },
              ],
              days: ['Jan', 'Feb', 'Mar'],
              label: 'A made-up price moves between a floor at $40, which it touches three times, and a ceiling at $60',
              caption: 'AAPL · made-up figures',
            },
            line: 'Price keeps turning at the same levels.',
            lines: [
              'A floor is called support: falls have tended to stop there.',
              'A ceiling is called resistance: rises have tended to stall there.',
              'Three touches make it worth watching.',
              'A level can break, so it is a place to look, not a promise.',
            ],
            tryIt: { screen: 'apple', does: 'look for a level its chart has turned at' },
          },
          {
            kind: 'question',
            line: 'Price fell to the same level three times and turned up: what is that level called?',
            answers: [
              { value: 'support', label: 'Support', why: 'Support sits under the price, and resistance sits above it.' },
              { value: 'resistance', label: 'Resistance', why: 'Resistance is the ceiling, where rises have stalled.' },
            ],
            right: 'support',
          },
        ],
        learned: 'You can spot a level worth watching.',
        topic: 'support-resistance',
      },
      {
        id: 'momentum',
        title: 'Momentum',
        minutes: 2,
        cards: [
          {
            kind: 'picture',
            picture: {
              kind: 'sketch',
              ...MOMENTUM_PICTURE,
              label: 'A made-up price rises for twelve weeks: up $12 over the first four, and only $3 over the last four',
              caption: 'MSFT · made-up figures over 12 weeks',
            },
            line: 'Momentum is how fast the price is moving.',
            lines: [
              'It compares the price now with the price some weeks back.',
              'Here the price is still rising, but each month adds less.',
              'Fading momentum often comes before a turn.',
              'Not always: a share can slow, then speed up again.',
            ],
            tryIt: { screen: 'nvidia-more', does: 'the figures behind the score' },
          },
          {
            kind: 'question',
            line: 'Tap the share that is still rising, but more slowly.',
            answers: [
              { value: 'faster', label: 'Climbs slowly at first and steeply at the end', why: 'This one is speeding up, so look for one that adds less each week.', picture: { kind: 'sketch', ...MOMENTUM_CHECK.faster, label: 'A line that climbs slowly at first and steeply at the end', caption: 'Made-up shares over the same 12 weeks' }, shows: { kind: 'sketch', ...MOMENTUM_MISTAKES.faster, label: 'Your pick again: a line that gets steeper towards the end', caption: 'A made-up share over 12 weeks' } },
              { value: 'slower', label: 'Climbs steeply at first and flattens near the top', why: 'Momentum has faded, and the direction has not changed.', picture: { kind: 'sketch', ...MOMENTUM_CHECK.slower, label: 'A line that climbs steeply at first and flattens near the top', caption: 'Made-up shares over the same 12 weeks' } },
              { value: 'falling', label: 'Goes down from start to end', why: 'This one is falling, so look for one that is still going up, but by less each week.', picture: { kind: 'sketch', ...MOMENTUM_CHECK.falling, label: 'A line that goes down from start to end', caption: 'Made-up shares over the same 12 weeks' }, shows: { kind: 'sketch', ...MOMENTUM_MISTAKES.falling, label: 'Your pick again: a line that goes down from start to end', caption: 'A made-up share over 12 weeks' } },
            ],
            right: 'slower',
          },
        ],
        learned: 'You can tell how fast from which way.',
      },
      {
        id: 'bollinger-bands',
        title: 'Bollinger Bands',
        minutes: 2,
        cards: [
          {
            kind: 'picture',
            picture: {
              kind: 'band',
              ...BOLLINGER_CHART,
              notes: [
                { says: 'Narrow: quiet weeks', at: 31, side: 'over' },
                { says: 'Wide: big moves', at: 102, side: 'over' },
              ],
              keys: [{ name: 'Price', slot: 'own' }, { name: '20-day average and band', slot: 0 }],
              days: ['Jul', 'Sep', 'Dec'],
              label: 'A made-up price inside a shaded band round its 20-day average: the band is narrow in the quiet weeks and wide when the price swings',
              caption: 'NVDA · made-up figures over six months',
            },
            line: 'The band widens when the price gets jumpy.',
            lines: [
              'The usual setting puts the band two standard deviations each side of the 20-day average.',
              'That is a measure of how much the price has been moving.',
              'Here 82% of closes are inside it.',
              'A touch of the edge is not a signal: in a strong run the price can follow the edge for weeks.',
            ],
            tryIt: { screen: 'nvidia-more', does: 'Chart with indicators, bands switched on' },
          },
          {
            kind: 'question',
            line: 'Tap where the price has been jumpiest.',
            on: { kind: 'sketch', ...BAND_CHECK, label: 'A made-up price in its band from July to December: narrow until August, wider in September, widest in December', caption: 'Made-up figures over six months' },
            answers: [
              { value: 'narrow', label: 'August, where the band is narrow', why: 'The band is narrow there, which means quiet weeks.', spot: place(21, 47), shows: { kind: 'sketch', ...BAND_MISTAKES.narrow, label: 'The same price in its band, with the quiet weeks named where the band is narrow', caption: 'Made-up figures over six months' } },
              { value: 'wider', label: 'September, where the band is wider', why: 'The band is wider there, but look for the most room between its two edges.', spot: place(48, 36), shows: { kind: 'sketch', ...BAND_MISTAKES.wider, label: 'The same price in its band, wider in September than before', caption: 'Made-up figures over six months' } },
              { value: 'widest', label: 'December, where the band is widest', why: 'The band is widest there: width is what it measures, and it does not say which way.', spot: place(88, 67) },
            ],
            right: 'widest',
          },
        ],
        learned: "You can read a band's width as how jumpy the price has been.",
      },
      {
        id: 'which-chart-to-read',
        title: 'Which chart to read',
        minutes: 2,
        cards: [
          {
            kind: 'picture',
            picture: {
              kind: 'sketch',
              size: [256, 158],
              parts: [
                { box: [1, 22, 121, 98], round: 8, edge: 'rule' },
                { says: 'Today', at: [4, 14] },
                { line: '9,38.8 24,43.5 39,53 54,66.3 69,73.9 84,87.2 99,94.8 114,100.5', ink: 'two', thick: 2.5 },
                { says: 'Looks like a crash', at: [61.5, 138], lean: 'middle' },
                { says: '10am', at: [4, 154], look: 'quiet' },
                { says: '4pm', at: [120, 154], lean: 'end', look: 'quiet' },
                { box: [134, 22, 121, 98], round: 8, edge: 'rule' },
                { says: 'This year', at: [137, 14] },
                { line: '142,103.9 151.5,97.8 161.1,100.9 170.6,90.2 180.2,82.6 189.7,85.7 199.3,73.5 208.8,64.4 218.4,67.4 227.9,53.8 237.5,40.1 247,46.2', ink: 'one', thick: 2.5 },
                { box: [239.5, 33.1, 13, 22], round: 3, fill: 'two', faint: 0.25, edge: 'two' },
                { says: 'Today', at: [251, 88.1], lean: 'end' },
                { says: 'A rise, small dip', at: [194.5, 138], lean: 'middle' },
                { says: 'Jan', at: [137, 154], look: 'quiet' },
                { says: 'Dec', at: [253, 154], lean: 'end', look: 'quiet' },
              ],
              label: 'One share drawn twice: today falls steeply, and the same day is a small dip at the end of a year that rose',
              caption: 'One made-up share, today and this year',
            },
            line: 'One share, two charts.',
            lines: [
              'Neither is wrong, because they answer different questions.',
              'A five-minute chart is about today.',
              'A daily chart is about months.',
              'The shorter the chart, the more of it is noise.',
            ],
            tryIt: { screen: 'charts', does: 'change the period', group: 'research' },
          },
          {
            kind: 'question',
            line: "You plan to hold for years and today's chart is falling fast: which chart answers your question?",
            answers: [
              { value: 'daily', label: 'The daily or weekly one', why: 'It shows the trend over the time you care about.' },
              { value: 'minute', label: 'The one-minute one', why: "It shows today's noise, not the years you plan for." },
              { value: 'best', label: 'Whichever looks best', why: 'Picking the chart you like is picking the answer you like.' },
            ],
            right: 'daily',
          },
        ],
        learned: 'You can match the chart to the question.',
        topic: 'timeframes',
      },
    ],
  },
  {
    id: 'indicators-and-their-limits',
    title: 'Indicators and their limits',
    about: 'Readings beside the price.',
    lessons: [
      {
        id: 'volume',
        title: 'Volume',
        minutes: 2,
        cards: [
          {
            kind: 'picture',
            picture: {
              kind: 'amounts',
              rows: [
                { name: 'Quiet day, up 3%', value: 0.6, text: '0.6x', tone: 'quiet' },
                { name: 'Normal day, up 3%', value: 1, text: '1.0x', tone: 'accent' },
                { name: 'Busy day, up 3%', value: 2, text: '2.0x', tone: 'positive' },
              ],
              of: 2,
              mark: { at: 1, name: 'A normal day, 1.0x' },
              label: 'How busy three made-up days were, each with the same 3% rise',
              caption: 'NVDA · three made-up days',
            },
            line: 'The same rise means more on a busy day.',
            lines: [
              'Volume is how many shares changed hands.',
              'Lyra compares it with a normal day.',
              'Volume backs a move, but it does not choose the direction.',
            ],
            tryIt: { screen: 'nvidia-more', does: 'Volume ratio, in the figures behind the score', group: 'research' },
          },
          {
            kind: 'question',
            line: 'A share rises 4% on half its usual volume: what is the fair read?',
            answers: [
              { value: 'little', label: 'The move has little behind it so far', why: 'Half the usual trading is thin support for a move.' },
              { value: 'confirmed', label: 'The move is confirmed', why: 'Confirmation would need a busier day than normal.' },
              { value: 'back', label: 'The share will fall back', why: 'A quiet rise is weaker evidence, not a forecast.' },
            ],
            right: 'little',
          },
        ],
        learned: 'You can check whether a move had trading behind it.',
        topic: 'volume-confirmation',
      },
      {
        id: 'overbought-and-oversold',
        title: 'Overbought and oversold',
        minutes: 2,
        cards: [
          {
            kind: 'picture',
            picture: {
              kind: 'sketch',
              ...OVERSOLD_PICTURE,
              label: 'A made-up price falls for three months: its RSI goes under 30 at $81 and mostly stays there while the price falls on to $61',
              caption: 'ADBE · made-up price and RSI over three months',
            },
            line: 'Oversold can stay oversold.',
            lines: [
              'RSI runs from 0 to 100.',
              'By the usual setting, above 70 is called overbought and under 30 oversold.',
              'Both describe how hard the buying or selling has been.',
              'Here RSI was under 30 on 48 days, and the price fell another 25%, from $81 to $61.',
              'What RSI is saying shows the same at the top.',
            ],
            tryIt: { screen: 'nvidia-page', does: 'RSI, in its score' },
          },
          {
            kind: 'question',
            line: 'Tap where RSI is under 30.',
            on: { kind: 'sketch', ...RSI_CHECK, label: 'A made-up RSI from September to December: over 70 early on, between the lines in October, under 30 in December', caption: 'Made-up figures over three months' },
            answers: [
              { value: 'over', label: 'Early October, RSI near 95', why: 'RSI is over 70 there, which is called overbought: the buying has been hard.', spot: placeBeside(31, 5), shows: { kind: 'sketch', ...RSI_MISTAKES.over, label: 'The same RSI, with the part over 70 named as overbought', caption: 'Made-up figures over three months' } },
              { value: 'between', label: 'Late October, RSI near 54', why: 'Between the usual lines at 30 and 70, RSI is called neither overbought nor oversold.', spot: placeBeside(52, 46), shows: { kind: 'sketch', ...RSI_MISTAKES.between, label: 'The same RSI, with the part between 30 and 70 named', caption: 'Made-up figures over three months' } },
              { value: 'under', label: 'December, RSI near 13', why: 'The selling has been hard, which is what oversold describes, and it does not say the fall is over.', spot: placeBeside(86, 87) },
            ],
            right: 'under',
          },
        ],
        learned: 'You can name the 30 and 70 lines, and what they describe.',
        topic: 'rsi',
      },
      {
        id: 'what-rsi-is-saying',
        title: 'What RSI is saying',
        minutes: 2,
        cards: [
          {
            kind: 'picture',
            picture: {
              kind: 'sketch',
              size: [256, 190],
              parts: [
                { says: 'Price', at: [0, 12] },
                { line: '28,62 250,62', ink: 'rule' },
                { line: '28,56 55.8,51.2 83.5,47.2 111.2,41.6 139,37.6 166.8,32 194.5,27.2 222.2,24 250,28.8', ink: 'ink', thick: 2 },
                { says: 'Still rising', at: [188.5, 19.2], lean: 'end' },
                { says: 'RSI', at: [0, 84] },
                { box: [51.8, 98, 174.5, 34], round: 4, fill: 'one', faint: 0.14 },
                { line: '28,132 250,132', ink: 'rule', dash: '4 3' },
                { says: '70', at: [0, 136], look: 'quiet' },
                { line: '28,145.6 55.8,128.6 83.5,121.8 111.2,115 139,120.1 166.8,113.3 194.5,118.4 222.2,125.2 250,152.4', ink: 'one', thick: 2.5 },
                { says: 'Above 70 for six weeks', at: [139, 108], lean: 'middle' },
                { dot: [250, 152.4], ink: 'two' },
                { says: 'Back under 70', at: [242, 168], lean: 'end' },
                { says: 'Week 1', at: [28, 186], look: 'quiet' },
                { says: 'Week 8', at: [250, 186], lean: 'end', look: 'quiet' },
              ],
              label: 'A price that keeps rising while RSI sits above 70 for six weeks, then drops back under the line',
              caption: 'A made-up share and its RSI over eight weeks',
            },
            line: 'A high RSI can stay high.',
            lines: [
              'In a strong rise, RSI can sit for weeks above 70, the usual line for "bought hard".',
              'So "bought hard" does not mean "about to fall".',
              'The turn says more than the number.',
              'Read it beside the trend, never on its own.',
            ],
            tryIt: { screen: 'nvidia-page', does: 'RSI, in its score', group: 'research' },
          },
          {
            kind: 'question',
            line: 'RSI has been above 70 for three weeks in a strong rise: what does it say?',
            answers: [
              { value: 'strong', label: 'The recent rises have been strong', why: 'Above 70, recent rises have been much larger than recent falls.' },
              { value: 'due', label: 'A fall is due this week', why: 'RSI can stay high for a long time, so it sets no date.' },
              { value: 'broken', label: 'The gauge is broken', why: 'Staying high is normal in a strong rise.' },
            ],
            right: 'strong',
          },
        ],
        learned: 'You can read a high RSI without rushing.',
        topic: 'rsi',
      },
      {
        id: 'macd-in-one-picture',
        title: 'MACD in one picture',
        minutes: 2,
        cards: [
          {
            kind: 'picture',
            picture: {
              kind: 'sketch',
              ...MACD_PICTURE,
              label: 'Two averages of a made-up price, with the gap between them shaded, and the same gap drawn on its own below: it grows as the fast average pulls away from the slow one',
              caption: 'MSFT · made-up figures over three months',
            },
            line: 'MACD is the gap between two averages.',
            lines: [
              'When the fast average is above the slow one, MACD is above zero.',
              'When the gap grows, the move is gaining pace.',
              'The signal line in What MACD is saying is an average of this line.',
              'All of it is built from averages, so it runs late and says nothing about how far.',
            ],
            tryIt: { screen: 'nvidia-more', does: 'Chart with indicators' },
          },
          {
            kind: 'question',
            line: 'Tap where MACD is above zero and shrinking.',
            on: { kind: 'sketch', ...MACD_CHECK, label: 'A made-up MACD from September to December: below zero, then above it and growing, then above it and shrinking', caption: 'Made-up figures over three months' },
            answers: [
              { value: 'below', label: 'September, below zero', why: 'MACD is below zero there: the fast average is under the slow one.', spot: place(22, 64), shows: { kind: 'sketch', ...MACD_MISTAKES.below, label: 'The same MACD, with the part below zero named', caption: 'Made-up figures over three months' } },
              { value: 'growing', label: 'October, above zero and climbing', why: 'The gap is getting wider there, so the move is gaining pace.', spot: place(40, 31), shows: { kind: 'sketch', ...MACD_MISTAKES.growing, label: 'The same MACD, with the part that is still growing named', caption: 'Made-up figures over three months' } },
              { value: 'shrinking', label: 'November, above zero and coming down', why: 'The move is losing pace: the fast average is still above the slow one, but by less.', spot: place(74, 29) },
            ],
            right: 'shrinking',
          },
        ],
        learned: 'You can say what MACD is made of.',
        topic: 'macd',
      },
      {
        id: 'what-macd-is-saying',
        title: 'What MACD is saying',
        minutes: 2,
        cards: [
          {
            kind: 'picture',
            picture: {
              kind: 'sketch',
              size: [256, 188],
              parts: [
                { says: 'Price', at: [0, 12] },
                { line: '28,25.3 52.7,33.3 77.3,40 102,46.7 126.7,52 151.3,48 176,42.7 200.7,38.7 225.3,36 250,33.3', ink: 'ink', thick: 2 },
                { line: '126.7,58 126.7,155.2', ink: 'rule', dash: '2 3' },
                { line: '176,80 176,134.8', ink: 'rule', dash: '2 3' },
                { says: 'MACD', at: [0, 88] },
                { line: '28,110.8 52.7,119.2 77.3,128.8 102,137.2 126.7,143.2 151.3,145.6 176,134.8 200.7,133.6 225.3,128.8 250,122.8', ink: 'two', thick: 2, dash: '5 3' },
                { line: '28,118 52.7,132.4 77.3,144.4 102,152.8 126.7,155.2 151.3,150.4 176,134.8 200.7,122.8 225.3,113.2 250,104.8', ink: 'one', thick: 2.5 },
                { dot: [126.7, 52], ink: 'one' },
                { says: 'Turn, week 5', at: [118.7, 68], lean: 'end' },
                { line: '126.7,80 176,80', ink: 'ink', thick: 1.5 },
                { says: '2 weeks late', at: [182, 84] },
                { dot: [176, 134.8], ink: 'ink' },
                { says: 'Cross, week 7', at: [250, 164], lean: 'end' },
                { says: 'Week 1', at: [28, 184], look: 'quiet' },
                { says: 'Week 10', at: [250, 184], lean: 'end', look: 'quiet' },
              ],
              label: 'The price turns in week 5 and the MACD line crosses its signal line in week 7, two weeks later',
              keys: [{ name: 'MACD line', slot: 0 }, { name: 'Signal line', slot: 1 }],
              caption: 'A made-up share over ten weeks',
            },
            line: 'The cross comes after the turn.',
            lines: [
              'A cross is the moment MACD changes sides.',
              'MACD is built from averages, and averages run late.',
              'In a flat market it can cross back and forth and say very little.',
            ],
            tryIt: { screen: 'nvidia-more', does: 'RSI and MACD', group: 'research' },
          },
          {
            kind: 'question',
            line: 'Price is moving sideways and MACD has crossed five times this month: what is the fair read?',
            answers: [
              { value: 'little', label: 'The crosses mean little here', why: 'With no trend, small moves are enough to cross the lines.' },
              { value: 'five', label: 'Five strong signals', why: 'Crosses that keep undoing each other agree on nothing.' },
              { value: 'rise', label: 'A big rise is coming', why: 'A cross reads the push so far, not what comes next.' },
            ],
            right: 'little',
          },
        ],
        learned: 'You know when a MACD cross is worth less.',
        topic: 'macd',
      },
      {
        id: 'the-setup-lyra-scores',
        title: 'The setup Lyra scores',
        minutes: 2,
        cards: [
          {
            kind: 'picture',
            picture: {
              kind: 'marked',
              lines: [{ look: 'own', end: true, points: [60, 58, 55, 51, 46, 42, 38, 35, 33, 32, 33, 35] }],
              top: 64,
              bottom: 26,
              grid: [60, 45, 30],
              shade: { from: 8, to: 11, tone: 'positive' },
              labels: [
                { says: 'Starting to turn', look: 'tip', side: 'over', at: 11, value: 48 },
                { says: 'Sold hard', look: 'plain', at: 0, value: 40 },
              ],
              days: ['Week 1', 'Week 12'],
              signs: [
                { name: 'RSI 42, and rising', second: 'Between 35 and 50' },
                { name: 'MACD bars shrinking', second: 'Still below zero' },
                { name: 'Price close to its low' },
              ],
              label: 'A made-up share falls hard from $60 to $32, then steadies and starts to turn in the last three weeks',
              caption: 'ADBE · made-up figures',
            },
            line: 'Lyra looks for a fall that is starting to turn.',
            lines: [
              'It is not looking for the strongest share of the day.',
              'Three things, best seen together.',
              'Most of the recovery has not happened yet, if it comes.',
            ],
            tryIt: { screen: 'radar', does: 'open a strong setup' },
          },
          {
            kind: 'question',
            line: 'A share has hit a new high every day this month: why might its Lyra score be low?',
            answers: [
              { value: 'running', label: 'It is not recovering from a fall', why: 'Lyra scores early turns, so a share already running does not fit.' },
              { value: 'fall', label: 'Lyra thinks it will fall', why: 'A low score says the setup is missing, not that a fall is coming.' },
              { value: 'bad', label: 'It is a bad company', why: 'The score reads price and trading, not how good the business is.' },
            ],
            right: 'running',
          },
        ],
        learned: 'You know the shape Lyra scores, and the shapes it does not.',
        topic: 'momentum-recovery',
      },
      {
        id: 'what-an-indicator-cannot-tell-you',
        title: 'What an indicator cannot tell you',
        minutes: 2,
        cards: [
          {
            kind: 'picture',
            picture: {
              kind: 'sketch',
              ...NOT_KNOWN_PICTURE,
              label: 'A made-up price up to today, the part indicators use, then a blank part after today that is not known',
              caption: 'A made-up share',
            },
            line: 'Every indicator is worked out from prices that already happened.',
            lines: [
              'Momentum, averages, bands, RSI and MACD rearrange the same past prices.',
              'They describe, and do not know what comes next.',
              "Lyra's own score is the same kind of thing.",
              'Treat it as a reading list until it passes its market test.',
            ],
            tryIt: { screen: 'track-record', does: '' },
          },
          {
            kind: 'question',
            line: 'Tap the part every indicator is worked out from.',
            on: { kind: 'sketch', ...NOT_KNOWN_CHECK, label: 'A made-up price from September to today, then a blank part for what comes next', caption: 'A made-up share' },
            answers: [
              { value: 'past', label: 'The prices up to today', why: 'RSI, MACD and the averages all rearrange that one part, and none of them has the part after today.', spot: place(30, 28) },
              { value: 'next', label: 'The part after today', why: 'That part has not happened yet, so no indicator has it.', spot: place(81, 50), shows: { kind: 'sketch', ...NOT_KNOWN_MISTAKES.next, label: 'The same price up to today, with the part after it named as not known yet', caption: 'A made-up share' } },
            ],
            right: 'past',
          },
        ],
        learned: 'You can treat an indicator as a description, not a forecast.',
      },
    ],
  },
  {
    id: 'the-calendar',
    title: 'The calendar',
    about: 'Dates that can move a price, known in advance.',
    lessons: [
      {
        id: 'earnings-day',
        title: 'Earnings day',
        minutes: 2,
        cards: [
          {
            kind: 'picture',
            picture: {
              kind: 'sketch',
              size: [256, 170],
              parts: [
                { line: '30,150 250,150', ink: 'rule' },
                { box: [167.5, 22, 82.5, 128], round: 4, fill: 'one', faint: 0.1 },
                { line: '167.5,18 167.5,150', ink: 'rule', dash: '4 3' },
                { says: 'Results day', at: [161.5, 34], lean: 'end' },
                { line: '30,83.9 57.5,81.4 85,84.7 112.5,82.6 140,83.9 167.5,82.2', ink: 'ink', thick: 2 },
                { line: '167.5,82.2 195,42.5 222.5,46.7 250,40.5', ink: 'one', thick: 2.5, dash: '6 4' },
                { line: '167.5,82.2 195,125.2 222.5,121.1 250,127.3', ink: 'two', thick: 2.5, dash: '6 4' },
                { says: '+10%?', at: [250, 32.5], lean: 'end' },
                { says: '-10%?', at: [250, 143.3], lean: 'end' },
                { says: '0%', at: [0, 87.9], look: 'quiet' },
                { says: 'Mon', at: [30, 166], look: 'quiet' },
                { says: 'Fri', at: [250, 166], lean: 'end', look: 'quiet' },
              ],
              label: 'A quiet week until results day, then two dashed paths: up ten percent or down ten percent',
              caption: 'A made-up week',
            },
            line: 'Quiet, then a big move.',
            lines: [
              'A few times a year, a company shows how it did.',
              'The date is usually announced in advance, so it can be planned around.',
              'Up or down: nobody knows which.',
              'Good results can still disappoint people who expected more.',
            ],
            tryIt: { screen: 'calendar', does: 'Earnings', group: 'discover' },
          },
          {
            kind: 'question',
            line: 'Results are out tomorrow: what do you know for sure?',
            answers: [
              { value: 'large', label: 'The move could be large, either way', why: 'The date is certain, but the direction is not.' },
              { value: 'up', label: 'It will go up', why: 'Good results can still disappoint people who expected more.' },
              { value: 'down', label: 'It will go down', why: 'Nobody knows the direction before the results are out.' },
            ],
            right: 'large',
          },
        ],
        learned: 'You know what an earnings day can and cannot tell you.',
      },
      {
        id: 'rate-decisions',
        title: 'Rate decisions',
        minutes: 2,
        cards: [
          {
            kind: 'picture',
            picture: {
              kind: 'sketch',
              size: [256, 160],
              parts: [
                { box: [1, 22, 121, 92], round: 8, edge: 'rule' },
                { says: 'Expected cut', at: [4, 14] },
                { line: '84.7,28 84.7,108', ink: 'rule', dash: '4 3' },
                { says: 'Decision', at: [80.7, 36], lean: 'end', look: 'quiet' },
                { line: '9,87.5 24.1,82.6 39.3,76.8 54.4,71 69.6,66.1 84.7,62.8 99.9,61.1 115,61.9', ink: 'one', thick: 2.5 },
                { says: '0.2%', at: [61.5, 138], lean: 'middle', look: 'large' },
                { says: 'move that day', at: [61.5, 154], lean: 'middle', look: 'quiet' },
                { box: [134, 22, 121, 92], round: 8, edge: 'rule' },
                { says: 'Surprise: no cut', at: [137, 14] },
                { line: '217.7,28 217.7,108', ink: 'rule', dash: '4 3' },
                { says: 'Decision', at: [213.7, 36], lean: 'end', look: 'quiet' },
                { line: '142,62.8 157.1,61.9 172.3,63.6 187.4,62.8 202.6,61.9 217.7,62.8 232.9,77.6 248,76.8', ink: 'two', thick: 2.5 },
                { says: '1.8%', at: [194.5, 138], lean: 'middle', look: 'large' },
                { says: 'move that day', at: [194.5, 154], lean: 'middle', look: 'quiet' },
              ],
              label: 'Two rate decisions side by side, with the days before each: after a slow climb an expected cut moved prices 0.2% on the day, and a surprise moved them 1.8%',
              caption: 'Two made-up decisions, and the days before each',
            },
            line: 'The surprise moves prices more than the decision.',
            lines: [
              'Central banks decide what short-term borrowing costs, on dates set long before.',
              'When everyone expects a cut, much of it is already in the price.',
              'A decision nobody expected can move many markets at once.',
            ],
            tryIt: { screen: 'calendar', does: 'Economy', group: 'discover' },
          },
          {
            kind: 'question',
            line: 'A rate cut everyone expected arrives and shares hardly move: why?',
            answers: [
              { value: 'priced', label: 'It was already in the price', why: 'People had acted on it before the day.' },
              { value: 'matter', label: 'Rates do not matter', why: 'They matter a lot, which is why people try to guess them early.' },
              { value: 'heard', label: 'Nobody has heard yet', why: 'Rate decisions are public straight away.' },
            ],
            right: 'priced',
          },
        ],
        learned: 'You know why an expected decision can pass quietly.',
      },
      {
        id: 'ex-dividend-dates',
        title: 'Ex-dividend dates',
        minutes: 2,
        cards: [
          {
            kind: 'picture',
            picture: {
              kind: 'sketch',
              size: [256, 148],
              parts: [
                { box: [52, 22, 99, 106], round: 4, fill: 'one', faint: 0.1 },
                { line: '151,18 151,128', ink: 'rule', dash: '4 3' },
                { says: 'Ex-dividend date', at: [151, 12], lean: 'middle' },
                { line: '52,56.8 101.5,59.9 150,59.9', ink: 'ink', thick: 2.5 },
                { line: '150,59.9 152,90.1', ink: 'two', thick: 2.5 },
                { line: '152,90.1 200.5,87.1 250,90.1', ink: 'ink', thick: 2.5 },
                { line: '163,59.9 163,90.1', ink: 'two', thick: 1.5 },
                { line: '159,59.9 167,59.9', ink: 'two', thick: 1.5 },
                { line: '159,90.1 167,90.1', ink: 'two', thick: 1.5 },
                { says: '20c payment', at: [173, 79] },
                { says: '$10.00', at: [0, 63.9], look: 'quiet' },
                { says: '$9.80', at: [0, 94.1], look: 'quiet' },
                { says: 'Own it before:', at: [145, 108], lean: 'end' },
                { says: 'payment is yours', at: [145, 122], lean: 'end', look: 'quiet' },
                { line: '52,128 250,128', ink: 'rule' },
                { says: 'Mon', at: [52, 144], look: 'quiet' },
                { says: 'Fri', at: [250, 144], lean: 'end', look: 'quiet' },
              ],
              label: 'A ten dollar share drops to nine dollars eighty on its ex-dividend date, the size of the twenty cent payment',
              caption: 'A made-up $10.00 share that pays 20 cents',
            },
            line: 'The price often drops by about the payment.',
            lines: [
              'Own the share before that date and the payment is yours.',
              'Get it on or after that date and you wait for the next one.',
              'The cash is on its way out of the company, so the share is worth about that much less.',
            ],
            tryIt: { screen: 'us-share', does: 'the Dividend row, if it pays one', group: 'research' },
          },
          {
            kind: 'question',
            line: 'A share pays a 2% dividend and drops 2% on its ex-dividend date: what is the likeliest reason?',
            answers: [
              { value: 'payment', label: 'The payment came out of the price', why: 'The price fell by about what shareholders will be paid.' },
              { value: 'news', label: 'Bad news came out', why: 'The drop matches the payment, so no bad news is needed to explain it.' },
              { value: 'missed', label: 'Free money was missed', why: 'The payment and the drop roughly cancel out.' },
            ],
            right: 'payment',
          },
        ],
        learned: 'You can tell a dividend drop from other falls.',
      },
      {
        id: 'before-and-after',
        title: 'Before and after',
        minutes: 2,
        cards: [
          {
            kind: 'picture',
            picture: {
              kind: 'sketch',
              size: [256, 154],
              parts: [
                { box: [28, 24, 123.3, 110], round: 4, fill: 'one', faint: 0.1 },
                { line: '151.3,18 151.3,134', ink: 'rule', dash: '4 3' },
                { says: 'Results, week 6', at: [151.3, 12], lean: 'middle' },
                { line: '28,109 52.7,104 77.3,94 102,84 126.7,69 151.3,49 176,74 200.7,79 225.3,76.5 250,79', ink: 'ink', thick: 2.5 },
                { dot: [151.3, 49], ink: 'two' },
                { says: 'The guess: up 12%', at: [31, 124] },
                { says: 'Then it slips', at: [250, 99], lean: 'end' },
                { line: '28,134 250,134', ink: 'rule' },
                { says: 'Week 1', at: [28, 150], look: 'quiet' },
                { says: 'Week 10', at: [250, 150], lean: 'end', look: 'quiet' },
              ],
              label: 'A share rises twelve percent before its results, the results are good but no better than the guess, and the price slips',
              caption: 'A made-up share, results in week 6',
            },
            line: 'Good news can still send a price down.',
            lines: [
              'Before a date, people guess, and the price holds the guess.',
              'After it, the news replaces the guess.',
              'These results were good, but no better than the guess, so the price slipped even though nothing went wrong.',
            ],
            tryIt: { screen: 'apple-more', does: 'Next earnings, under Coming up', group: 'research' },
          },
          {
            kind: 'question',
            line: 'A company reports record profit and its share falls: what is the likeliest reason?',
            answers: [
              { value: 'expected', label: 'People had expected even more', why: 'The price held a bigger guess than the news delivered.' },
              { value: 'real', label: 'The profit was not real', why: 'A fall on good news is usually about what people expected.' },
              { value: 'ignore', label: 'Prices ignore profit', why: 'Over years they tend to follow it, but on the day they follow the surprise.' },
            ],
            right: 'expected',
          },
        ],
        learned: 'You can ask what was expected, not only what happened.',
      },
    ],
  },
  {
    id: 'putting-it-together',
    title: 'Putting it together',
    about: 'From a score to a plan you wrote yourself.',
    lessons: [
      {
        id: 'from-a-score-to-a-plan',
        title: 'From a score to a plan',
        minutes: 2,
        cards: [
          {
            kind: 'picture',
            picture: {
              kind: 'sketch',
              size: [256, 156],
              parts: [
                { box: [160, 87, 90, 36], round: 4, fill: 'two', faint: 0.14 },
                { line: '58,87 250,87', ink: 'one', thick: 1.5, dash: '5 3' },
                { line: '58,123 250,123', ink: 'two', thick: 1.5, dash: '5 3' },
                { says: 'Entry', at: [0, 91] },
                { says: 'Your exit', at: [0, 127] },
                { says: 'Size: what', at: [205, 103], lean: 'middle' },
                { says: 'you can lose', at: [205, 117], lean: 'middle' },
                { line: '40,105 75,91.5 110,96 145,78 180,64.5 215,69 250,51', ink: 'ink', thick: 2.5 },
                { dot: [250, 51], ink: 'one', size: 4.5 },
                { says: 'Score 82', at: [242, 41], lean: 'end' },
                { line: '40,150 250,150', ink: 'rule' },
              ],
              label: 'A share with a score of 82, and the plan drawn on its chart: an entry level, an exit level below it, and the size as the band between them',
              caption: 'A made-up share and score',
            },
            line: 'A score is where the work starts.',
            lines: [
              'A score says the data fits a setup.',
              'It does not know your money, your goals or your patience.',
              'A plan is four written lines: why, entry, size and exit.',
              'No score can know what happens next.',
            ],
            tryIt: { screen: 'plan-a-trade', does: 'pick a share, read its plan' },
          },
          {
            kind: 'question',
            line: 'A name scores 82 and nothing else is written down: what do you have?',
            answers: [
              { value: 'look', label: 'A reason to look closer', why: 'The score starts the work, and the plan is still blank.' },
              { value: 'plan', label: 'A plan', why: 'A plan also says why, the entry, the size and the exit.' },
              { value: 'promise', label: 'A promise', why: 'No score can know what happens next.' },
            ],
            right: 'look',
          },
        ],
        learned: 'You can turn a score into four written lines.',
      },
      {
        id: 'entry',
        title: 'Entry',
        minutes: 2,
        cards: [
          {
            kind: 'picture',
            picture: {
              kind: 'sketch',
              size: [256, 160],
              parts: [
                { line: '34,100 250,100', ink: 'one', thick: 1.5, dash: '5 3' },
                { says: '$48', at: [0, 104] },
                { says: '$52', at: [0, 64], look: 'quiet' },
                { line: '34,60 64.9,50 95.7,65 126.6,75 157.4,84 188.3,94 219.1,100 250,90', ink: 'ink', thick: 2.5 },
                { dot: [34, 60], ink: 'ink' },
                { says: 'Plan written, $52', at: [42, 38] },
                { says: 'Planned entry', at: [34, 116], look: 'one' },
                { dot: [219.1, 100], ink: 'one' },
                { says: 'It came to the level', at: [250, 132], lean: 'end' },
                { line: '34,140 250,140', ink: 'rule' },
                { says: 'Week 1', at: [34, 156], look: 'quiet' },
                { says: 'Week 3', at: [250, 156], lean: 'end', look: 'quiet' },
              ],
              label: 'A plan written at fifty two dollars with an entry at forty eight: the price comes down to the level in about two weeks',
              caption: 'A made-up share over three weeks',
            },
            line: 'Let the price come to you.',
            lines: [
              'An entry is a price chosen before it arrives.',
              'Choosing early lets the price come to you.',
              'Chasing means going to the price.',
              'Some never come back, and a missed trade costs no money.',
            ],
            tryIt: { screen: 'practice', does: 'study a past setup' },
          },
          {
            kind: 'question',
            line: 'Your planned entry is $48 and the price runs to $55 without you: what now?',
            answers: [
              { value: 'go', label: 'Let it go, or write a new plan', why: 'The old plan was for $48, so $55 needs reasons of its own.' },
              { value: 'in', label: 'Go in at $55 on the old plan', why: 'The exit and the size were worked out from $48.' },
              { value: 'double', label: 'Double the size to catch up', why: 'That is chasing, with more to lose.' },
            ],
            right: 'go',
          },
        ],
        learned: 'You can wait for a price instead of chasing one.',
      },
      {
        id: 'size',
        title: 'Size',
        minutes: 2,
        cards: [
          {
            kind: 'picture',
            picture: {
              kind: 'sketch',
              size: [254, 201],
              parts: [
                { says: '$5,000 put in', at: [0, 11] },
                { says: '2% to the exit', at: [254, 11], lean: 'end', look: 'quiet' },
                { box: [0.5, 18, 253, 18], round: 3, fill: 'negative-tint', edge: 'negative' },
                { says: '$100 lost', at: [127, 31.5], lean: 'middle', tone: 'negative' },
                { box: [0.5, 50, 101.6, 45], round: 3, fill: 'negative-tint', edge: 'negative' },
                { says: '$100 lost', at: [50.8, 77], lean: 'middle', tone: 'negative' },
                { says: '$2,000 put in', at: [113.6, 69] },
                { says: '5% to the exit', at: [113.6, 86], look: 'quiet' },
                { box: [0.5, 109, 50.8, 90], round: 3, fill: 'negative-tint', edge: 'negative' },
                { says: '$100', at: [25.4, 150], lean: 'middle', tone: 'negative' },
                { says: 'lost', at: [25.4, 166], lean: 'middle', tone: 'negative' },
                { says: '$1,000 put in', at: [62.8, 150] },
                { says: '10% to the exit', at: [62.8, 167], look: 'quiet' },
              ],
              note: ['Wider: more put in.', 'Taller: exit further away.'],
              label: 'Three boxes of one size, so each trade loses $100: $5,000 with an exit 2% away, $2,000 with an exit 5% away and $1,000 with an exit 10% away',
              caption: 'Made-up amounts',
            },
            line: 'Size comes from the exit, not from how sure you feel.',
            lines: [
              'First choose the most you would accept losing.',
              'Then divide it by the distance to your exit.',
              'The further away the exit, the smaller the amount.',
              'A price can jump past an exit, so a real loss can be bigger.',
            ],
            tryIt: { screen: 'position-size', does: 'move the stop price' },
          },
          {
            kind: 'question',
            line: 'You would accept losing $100 and your exit is 10% away: how much goes in?',
            answers: [
              { value: 'thousand', label: '$1,000', why: '10% of $1,000 is $100.' },
              { value: 'hundred', label: '$100', why: 'That is the loss you accept, not the amount you put in.' },
              { value: 'ten-thousand', label: '$10,000', why: '10% of $10,000 is $1,000, ten times what you accept.' },
            ],
            right: 'thousand',
          },
        ],
        learned: 'You can work out a size from an exit.',
        topic: 'position-sizing',
      },
      {
        id: 'level-and-exit',
        title: 'Level and exit',
        minutes: 2,
        cards: [
          {
            kind: 'picture',
            picture: {
              kind: 'sketch',
              size: [254, 172],
              parts: [
                { line: '0,22 179.3,22', ink: 'quiet', thick: 1.5, dash: '6 4' },
                { line: '0,148 179.3,148', ink: 'quiet', thick: 1.5, dash: '6 4' },
                { box: [123.4, 22, 55.9, 41], round: 3, fill: 'positive-tint', edge: 'positive' },
                { box: [123.4, 64, 55.9, 41], round: 3, fill: 'positive-tint', edge: 'positive' },
                { box: [123.4, 107, 55.9, 41], round: 3, fill: 'negative-tint', edge: 'negative' },
                { says: '$3 up', at: [151.3, 47], lean: 'middle', tone: 'positive' },
                { says: '$3 up', at: [151.3, 89], lean: 'middle', tone: 'positive' },
                { says: '$3 down', at: [151.3, 132], lean: 'middle', tone: 'negative' },
                { line: '0,50 23.9,78 47.8,113 71.6,134 95.5,120 119.4,106', ink: 'ink', thick: 2 },
                { dot: [119.4, 106], ink: 'ink', size: 5 },
                { says: 'Held at $48', at: [71.6, 165], lean: 'middle', look: 'quiet' },
                { line: '71.6,137 71.6,153', ink: 'quiet' },
                { says: '$56', at: [187.3, 26] },
                { says: 'Next level', at: [187.3, 41], look: 'quiet' },
                { says: '$50', at: [187.3, 110] },
                { says: 'Entry', at: [217.3, 110], look: 'quiet' },
                { says: '$47', at: [187.3, 152] },
                { says: 'Your exit', at: [187.3, 167], look: 'quiet' },
              ],
              label: 'A made-up share falls from $54, holds at $48 and is at $50 now, with an exit $3 below at $47 and the next level $6 above at $56, twice as far',
              caption: 'A made-up share, and nobody knows what comes next',
            },
            line: 'An exit is the price that says the idea was wrong.',
            lines: [
              'It sits where your reason stops being true, often just under a level that was meant to hold.',
              'The picture shows $2 of possible gain for each $1 at risk.',
              'The ratio says nothing about how likely either one is.',
            ],
            tryIt: { screen: 'plan-a-trade', does: 'type a stop and a target, read Reward to risk', group: 'desk' },
          },
          {
            kind: 'question',
            line: 'Entry $50, exit $47, next level $56: how does the possible gain compare with the possible loss?',
            answers: [
              { value: 'two', label: 'Two to one', why: 'It is $6 up against $3 down.' },
              { value: 'half', label: 'One to two', why: 'That is the other way round, since the gain here is the bigger side.' },
              { value: 'six', label: 'Six to one', why: 'The gain is $6, but the loss is $3, not $1.' },
            ],
            right: 'two',
          },
        ],
        learned: 'You can weigh an idea before going in.',
        topic: 'risk-reward',
      },
      {
        id: 'review',
        title: 'Review',
        minutes: 2,
        cards: [
          {
            kind: 'picture',
            picture: {
              kind: 'sketch',
              size: [254, 196],
              parts: [
                { box: [0, 0, 122, 196], round: 10, fill: 'blue-tint' },
                { says: 'Followed the plan', at: [61, 24], lean: 'middle' },
                { box: [9, 50, 48, 54], round: 3, fill: 'one' },
                { box: [65, 104, 48, 54], round: 3, fill: 'one' },
                { line: '9,104 113,104', ink: 'quiet' },
                { says: '+$300', at: [33, 121], lean: 'middle', tone: 'positive' },
                { says: '-$300', at: [89, 96], lean: 'middle', tone: 'negative' },
                { says: 'Good decisions', at: [61, 182], lean: 'middle' },
                { box: [132, 0, 122, 196], round: 10, fill: 'accent-tint' },
                { says: 'Ignored the plan', at: [193, 24], lean: 'middle' },
                { box: [141, 50, 48, 54], round: 3, fill: 'accent' },
                { box: [197, 104, 48, 54], round: 3, fill: 'accent' },
                { line: '141,104 245,104', ink: 'quiet' },
                { says: '+$300', at: [165, 121], lean: 'middle', tone: 'positive' },
                { says: '-$300', at: [221, 96], lean: 'middle', tone: 'negative' },
                { says: 'Poor decisions', at: [193, 182], lean: 'middle' },
              ],
              label: 'Four trades as bars: two followed the plan and were good decisions, two ignored it and were poor ones, and in each pair one made $300 and one lost $300',
              caption: 'Four made-up trades',
            },
            line: 'Judge the decision, not only the result.',
            lines: [
              'A good plan can lose, and a careless trade can win.',
              'Over many trades, the habit is what you keep.',
              'Ask three things in writing.',
              'Did I follow my plan?',
              'What did I expect?',
              'What would I repeat?',
              'Answer the first before looking at the money.',
            ],
            tryIt: { screen: 'trades', does: 'open a trade, add your reason', group: 'desk' },
          },
          {
            kind: 'question',
            line: 'You ignored your plan and made $300: how does that trade rate?',
            answers: [
              { value: 'poor', label: 'A win, but a poor decision', why: 'Luck paid this time, and the same habit could cost more next time.' },
              { value: 'good', label: 'A good decision', why: 'The result was good, but the plan was not followed.' },
              { value: 'skip', label: 'Not worth reviewing', why: 'Lucky wins can teach bad habits, so they are worth a look.' },
            ],
            right: 'poor',
          },
        ],
        learned: 'You can learn from a win as well as from a loss.',
      },
    ],
  },
  {
    id: 'what-you-can-own',
    title: 'What you can own',
    about: 'What each one is, and what can move it.',
    lessons: [
      {
        id: 'etfs',
        title: 'ETFs',
        minutes: 2,
        cards: [
          {
            kind: 'picture',
            picture: {
              kind: 'sketch',
              size: [254, 135],
              parts: [
                { box: [0, 0, 75.3, 37.7], fill: 'negative' },
                { box: [0, 37.7, 75.3, 37.7], fill: 'one' },
                { grid: [89.3, 0, 75.3, 75.3], across: 10, down: 5, gap: [1.5, 1.5], fill: 'one', lost: { share: 0.5, cell: 24 } },
                { grid: [178.7, 0, 75.3, 75.3], across: 10, down: 5, gap: [1.5, 1.5], fill: 'one', lost: { share: 0.2 } },
                { says: '-50%', at: [37.7, 97.3], lean: 'middle', look: 'figure', tone: 'negative' },
                { says: 'One company', at: [37.7, 114.3], lean: 'middle', look: 'quiet' },
                { says: 'halves', at: [37.7, 129.3], lean: 'middle', look: 'quiet' },
                { says: '-1%', at: [127, 97.3], lean: 'middle', look: 'figure', tone: 'negative' },
                { says: 'It is one of 50', at: [127, 114.3], lean: 'middle', look: 'quiet' },
                { says: 'in a basket', at: [127, 129.3], lean: 'middle', look: 'quiet' },
                { says: '-20%', at: [216.3, 97.3], lean: 'middle', look: 'figure', tone: 'negative' },
                { says: 'All 50 fall', at: [216.3, 114.3], lean: 'middle', look: 'quiet' },
                { says: 'by 20%', at: [216.3, 129.3], lean: 'middle', look: 'quiet' },
              ],
              note: ['Equal money in each square.', 'Red is lost.'],
              label: 'Three equal squares: one company on its own loses half, the same loss inside a basket of 50 equal companies takes 1%, and all 50 falling by 20% takes 20%',
              caption: 'Made-up falls',
            },
            line: 'ETFs are baskets you can own like one share.',
            lines: [
              'The letters stand for exchange-traded fund.',
              'One unit holds a small piece of everything in the basket.',
              'Many follow an index, such as the largest companies in a country.',
              'Most charge a yearly fee, so it is worth reading what it is.',
            ],
            tryIt: { screen: 'cybersecurity', does: 'look at its funds', group: 'discover' },
          },
          {
            kind: 'question',
            line: 'The whole market falls 20%: what would a fund that follows that market do?',
            answers: [
              { value: 'fall', label: 'Fall by about 20%', why: 'It holds the market, so it moves with the market.' },
              { value: 'flat', label: 'Stay flat', why: 'A basket spreads the risk of one company, not of the whole market.' },
              { value: 'rise', label: 'Rise', why: 'It follows the market down as well as up.' },
            ],
            right: 'fall',
          },
        ],
        learned: 'You know what a basket protects you from, and what it does not.',
      },
      {
        id: 'bonds',
        title: 'Bonds',
        minutes: 2,
        cards: [
          {
            kind: 'picture',
            picture: {
              kind: 'sketch',
              size: [254, 276],
              parts: [
                { says: 'You lend', at: [0, 11], look: 'quiet' },
                { box: [3, 22, 14, 52], round: 2, fill: 'quiet' },
                { says: '$1,000', at: [22, 34] },
                { line: '0,74.5 254,74.5', ink: 'rule' },
                { box: [26.4, 71.9, 14, 2.1], fill: 'one' },
                { box: [49.8, 71.9, 14, 2.1], fill: 'one' },
                { box: [73.2, 71.9, 14, 2.1], fill: 'one' },
                { box: [96.6, 71.9, 14, 2.1], fill: 'one' },
                { box: [120, 71.9, 14, 2.1], fill: 'one' },
                { box: [143.4, 71.9, 14, 2.1], fill: 'one' },
                { box: [166.8, 71.9, 14, 2.1], fill: 'one' },
                { box: [190.2, 71.9, 14, 2.1], fill: 'one' },
                { box: [213.6, 71.9, 14, 2.1], fill: 'one' },
                { box: [237, 71.9, 14, 2.1], fill: 'one' },
                { box: [237, 19.9, 14, 52], round: 2, fill: 'one' },
                { says: '$1,000', at: [232, 34], lean: 'end' },
                { says: 'Paid back', at: [254, 11], lean: 'end', look: 'quiet' },
                { says: '$40 a year', at: [127, 63], lean: 'middle' },
                { says: 'Year 0', at: [0, 90], look: 'quiet' },
                { says: 'Year 10', at: [254, 90], lean: 'end', look: 'quiet' },
                { says: 'Its price if sold early', at: [0, 118] },
                { line: '14.2,132.2 23.6,137 33,141.6 42.4,146.3 51.8,150.9 61.2,155.4 70.6,159.9 80,164.4 89.4,168.8 98.8,173.2 108.2,177.5 117.6,181.8 127,186 136.4,190.2 145.8,194.4 155.2,198.5 164.6,202.5 174,206.6 183.4,210.6 192.8,214.5 202.2,218.4 211.6,222.3 221,226.2 230.4,230', ink: 'one', thick: 2 },
                { line: '33,147.6 33,238', ink: 'rule' },
                { dot: [33, 141.6], ink: 'one', size: 5 },
                { says: '$1,085', at: [41, 135.6] },
                { says: '3%', at: [33, 254], lean: 'middle' },
                { line: '127,192 127,238', ink: 'rule' },
                { dot: [127, 186], ink: 'one', size: 5 },
                { says: '$1,000', at: [135, 180] },
                { says: '4%', at: [127, 254], lean: 'middle' },
                { line: '221,232.2 221,238', ink: 'rule' },
                { dot: [221, 226.2], ink: 'one', size: 5 },
                { says: '$923', at: [221, 214.2], lean: 'middle' },
                { says: '5%', at: [221, 254], lean: 'middle' },
                { line: '0,238 254,238', ink: 'rule' },
                { says: 'New bonds pay', at: [127, 271], lean: 'middle', look: 'quiet' },
              ],
              label: 'You lend $1,000, are paid $40 a year for ten years, then $1,000 back; sold early, its price is $1,085 when new bonds pay 3%, $1,000 at 4% and $923 at 5%',
              caption: 'A made-up 4% bond',
            },
            line: 'A bond is a loan you make, to a government or a company.',
            lines: [
              'When rates rise, older bonds are worth less: few would pay full price for 4% when new ones pay 5%.',
              'Held to the end, it still pays back in full if the borrower can pay.',
              'If not, you can lose money.',
            ],
            tryIt: { screen: 'economy', does: 'the 10-year bond yield', group: 'research' },
          },
          {
            kind: 'question',
            line: 'Interest rates go up: what usually happens to the price of bonds already out there?',
            answers: [
              { value: 'falls', label: 'It falls', why: 'Their fixed payments look smaller beside the new ones.' },
              { value: 'rises', label: 'It rises', why: 'That is what usually happens when rates go down.' },
              { value: 'nothing', label: 'Nothing', why: 'The payments stay the same, so it is the price that moves.' },
            ],
            right: 'falls',
          },
        ],
        learned: 'You know why bond prices and rates tend to move opposite ways.',
      },
      {
        id: 'term-deposits',
        title: 'Term deposits',
        minutes: 2,
        cards: [
          {
            kind: 'picture',
            picture: {
              kind: 'sketch',
              size: [254, 209],
              parts: [
                { shape: '52,165.4 142,17.4 142,54.4', fill: 'one', faint: 0.16 },
                { line: '52,165.4 142,54.4', ink: 'quiet', thick: 2 },
                { line: '52,165.4 142,17.4', ink: 'one', thick: 2.5 },
                { dot: [52, 165.4], ink: 'ink', size: 5 },
                { dot: [142, 17.4], ink: 'one', size: 5 },
                { dot: [142, 54.4], ink: 'quiet', size: 5 },
                { says: '$1,000', at: [43, 169.4], lean: 'end' },
                { says: '$1,040', at: [152, 21.4] },
                { says: 'deposit', at: [199, 21.4], look: 'quiet' },
                { says: '$1,030', at: [152, 58.4] },
                { says: 'shopping', at: [199, 58.4], look: 'quiet' },
                { says: '$10 ahead', at: [152, 39.9], look: 'one' },
                { says: '4%, set at the start', at: [103, 65.4], lean: 'end', look: 'quiet' },
                { says: 'Shop prices, 3%', at: [113, 125.9], look: 'quiet' },
                { line: '52,187.4 142,187.4', ink: 'rule' },
                { says: 'Today', at: [52, 203.4], lean: 'middle', look: 'quiet' },
                { says: 'Locked', at: [97, 203.4], lean: 'middle' },
                { says: '1 year', at: [142, 203.4], lean: 'middle', look: 'quiet' },
              ],
              label: 'In a made-up year $1,000 in a deposit at 4% becomes $1,040 while the same shopping rises 3%, from $1,000 to $1,030, which leaves $10 before tax',
              caption: 'A made-up year, before tax',
            },
            line: 'A term deposit locks money away for a set rate.',
            lines: [
              'The balance does not move with the market.',
              'If shop prices rise faster than the rate, your money pays for less.',
              'Taking it out early usually costs some of the interest.',
              'In Australia, the government guarantees deposits at licensed banks up to a limit.',
            ],
            tryIt: { screen: 'economy', does: 'set inflation beside a rate', group: 'research' },
          },
          {
            kind: 'question',
            line: 'A deposit pays 3% while prices rise 5%: what happens to what your money can pay for?',
            answers: [
              { value: 'shrinks', label: 'It shrinks', why: 'The balance grew, but prices grew faster.' },
              { value: 'grows', label: 'It grows by 3%', why: 'That is the balance, not what it can pay for.' },
              { value: 'same', label: 'It stays the same', why: 'It would stay the same only if the two numbers matched.' },
            ],
            right: 'shrinks',
          },
        ],
        learned: 'You can compare a deposit rate with rising prices.',
      },
      {
        id: 'reits',
        title: 'REITs',
        minutes: 2,
        cards: [
          {
            kind: 'picture',
            picture: {
              kind: 'sketch',
              size: [254, 226],
              parts: [
                { box: [0, 22, 30, 40], round: 2, fill: 'rule' },
                { grid: [3, 25.5, 18, 30], across: 2, down: 3, gap: [4, 5], fill: 'panel' },
                { box: [35, 4, 24, 58], round: 2, fill: 'rule' },
                { grid: [38, 7.5, 18, 50], across: 2, down: 5, gap: [4, 5], fill: 'panel' },
                { box: [64, 30, 34, 32], round: 2, fill: 'rule' },
                { grid: [67, 33.5, 27, 20], across: 3, down: 2, gap: [4, 5], fill: 'panel' },
                { box: [103, 12, 26, 50], round: 2, fill: 'rule' },
                { grid: [106, 15.5, 18, 40], across: 2, down: 4, gap: [4, 5], fill: 'panel' },
                { line: '0,62.5 129,62.5', ink: 'quiet' },
                { says: 'Many buildings', at: [64.5, 78], lean: 'middle', look: 'quiet' },
                { line: '140,40 196,40', ink: 'positive', thick: 2 },
                { shape: '202,40 193.9,36.1 193.9,43.9', fill: 'positive' },
                { says: 'Rent', at: [171, 32], lean: 'middle', tone: 'positive' },
                { box: [214, 22, 36, 36], round: 6, fill: 'one' },
                { says: '1', at: [232, 44], lean: 'middle', look: 'figure', tone: 'panel' },
                { says: 'Your unit', at: [254, 78], lean: 'end', look: 'quiet' },
                { line: '0,169 254,169', ink: 'rule' },
                { box: [18.6, 114, 47.4, 55], round: 3, fill: 'positive' },
                { box: [103.3, 114, 47.4, 88], round: 3, fill: 'negative' },
                { box: [188, 169, 47.4, 33], round: 3, fill: 'negative' },
                { line: '66,114 103.3,114', ink: 'quiet', dash: '3 3' },
                { line: '150.7,202 188,202', ink: 'quiet', dash: '3 3' },
                { says: '+5%', at: [42.3, 106], lean: 'middle', look: 'figure', tone: 'positive' },
                { says: '-8%', at: [127, 106], lean: 'middle', look: 'figure', tone: 'negative' },
                { says: '-3%', at: [211.7, 161], lean: 'middle', look: 'figure', tone: 'negative' },
                { says: 'Rent paid', at: [42.3, 220], lean: 'middle', look: 'quiet' },
                { says: 'Price fell', at: [127, 220], lean: 'middle', look: 'quiet' },
                { says: 'Your year', at: [211.7, 220], lean: 'middle' },
              ],
              label: 'Many buildings pay rent to each unit, and in a made-up year the rent paid 5% and the price fell 8%, so the year ended 3% down',
              caption: 'A made-up year',
            },
            line: 'REITs own buildings and pass on much of the rent.',
            lines: [
              'The letters stand for real estate investment trust.',
              'Many trade on the share market, so the price moves every trading day, like any share.',
              'Many borrow a lot, so rising rates can weigh on them.',
            ],
            tryIt: { screen: 'dividends', does: 'type a yield' },
          },
          {
            kind: 'question',
            line: 'How do REITs on the share market differ from owning a house?',
            answers: [
              { value: 'daily', label: 'Their price changes every trading day', why: 'A house changes in value too, but nobody quotes it to you all day.' },
              { value: 'cannot', label: 'They cannot fall', why: 'They can fall like any share.' },
              { value: 'rent', label: 'They earn no rent', why: 'Rent is where most of their income comes from.' },
            ],
            right: 'daily',
          },
        ],
        learned: 'You know what REITs pay, and what can still move.',
      },
      {
        id: 'currencies',
        title: 'Currencies',
        minutes: 2,
        cards: [
          {
            kind: 'picture',
            picture: {
              kind: 'sketch',
              size: [254, 175],
              parts: [
                { line: '0,151.2 196,151.2', ink: 'quiet', thick: 1.5, dash: '6 4' },
                { line: '106.7,69.2 182.8,25', ink: 'quiet', thick: 2, dash: '5 5' },
                { shape: '188,22 179,22.7 183,29.5', fill: 'quiet' },
                { line: '22,151.2 97.4,77.4', ink: 'positive', thick: 3 },
                { shape: '101.7,73.2 93.2,76.1 98.6,81.7', fill: 'positive' },
                { line: '106.7,69.2 182.8,112.4', ink: 'negative', thick: 3 },
                { shape: '188,115.4 182.9,108 179,114.8', fill: 'negative' },
                { dot: [22, 151.2], ink: 'ink', size: 5 },
                { dot: [106.7, 69.2], ink: 'ink', size: 5 },
                { dot: [192, 118.4], ink: 'one', size: 6 },
                { says: '$1,000 in', at: [0, 169.2] },
                { says: '$1,100', at: [100.7, 57.2], lean: 'middle' },
                { says: '$1,040', at: [202, 119.4] },
                { says: 'Up 4%', at: [202, 134.4], look: 'quiet' },
                { says: '$1,160', at: [198, 19] },
                { says: '1 · The share', at: [0, 77.2], look: 'quiet' },
                { says: '+10%', at: [0, 92.2], tone: 'positive' },
                { says: '2 · Currency', at: [110.7, 122.4], look: 'quiet' },
                { says: '-5.5%', at: [110.7, 137.4], tone: 'negative' },
                { says: 'Or +5.5%', at: [108.7, 16], look: 'quiet' },
              ],
              label: '$1,000 goes into a share overseas, which rises 10% to $1,100, then its currency falls 5.5%, which leaves $1,040, up 4%; had the currency risen 5.5% it would be $1,160',
              caption: 'A made-up year, to the nearest $10',
            },
            line: 'A share in another country can move twice.',
            lines: [
              'Its own price moves.',
              'So does the currency it is priced in.',
              'What you end up with depends on both.',
              'Here the currency took back more than half of the gain.',
              'It works the other way too, when the foreign currency gets stronger.',
            ],
            tryIt: { screen: 'economy', does: 'what the dollar buys', group: 'research' },
          },
          {
            kind: 'question',
            line: 'Your overseas share is flat and its currency rises 5% against yours: what happened to your holding?',
            answers: [
              { value: 'rose', label: 'It rose about 5% in your money', why: 'The price stood still, but that currency is worth more to you.' },
              { value: 'nothing', label: 'Nothing', why: 'The share stood still, but the currency did not.' },
              { value: 'fell', label: 'It fell 5%', why: 'That would need the foreign currency to weaken.' },
            ],
            right: 'rose',
          },
        ],
        learned: 'You can split a return into the share and the currency.',
      },
    ],
  },
  ORDERS_AND_INSTRUMENTS,
  DIVIDENDS_AND_TAX,
];

export function getTrack(id: string): Track | undefined {
  return TRACKS.find((track) => track.id === id);
}

/** Tracks that were split up: where the old address leads, and the lessons it held, in their places then. */
const SPLIT_TRACKS: ReadonlyMap<string, { opens: string; held: readonly string[] }> = new Map([
  ['reading-patterns', { opens: 'reading-a-chart', held: ['trend', 'support-and-resistance', 'the-setup-lyra-scores', 'volume', 'what-rsi-is-saying', 'what-macd-is-saying', 'which-chart-to-read'] }],
]);

/** The track an address names, for a page: a track that was split opens the one its first lesson went to. */
export function namedTrack(id: string): Track | undefined {
  return getTrack(id) ?? getTrack(SPLIT_TRACKS.get(id)?.opens ?? '');
}

/** A lesson by its track and its number (1 is the first), or undefined when there is none. */
export function getLesson(trackId: string, n: number): Lesson | undefined {
  if (!Number.isInteger(n) || n < 1) return undefined;
  return getTrack(trackId)?.lessons[n - 1];
}

/** A lesson's number in its track (1 is the first) from its stable id, or undefined when there is none. */
export function lessonNumber(trackId: string, id: string): number | undefined {
  const index = getTrack(trackId)?.lessons.findIndex((lesson) => lesson.id === id) ?? -1;
  return index >= 0 ? index + 1 : undefined;
}

/** Where a lesson sits, as its page says it: its place in its own track (learn-lessons-27-39-plan-d-v3.html). Lessons name each other by title, never by number. */
export function lessonPlace(track: { title: string; length: number }, n: number): string {
  return `Lesson ${n} of ${track.length} · ${track.title}`;
}

/** The lesson an address names, by its place in the track or its stable id, or null when there is none. */
export function namedLesson(trackId: string, raw: string): { track: Track; lesson: Lesson; n: number } | null {
  const split = SPLIT_TRACKS.get(trackId);
  if (split) {
    const id = /^\d+$/.test(raw) ? split.held[Number(raw) - 1] : split.held.find((held) => held === raw);
    const now = id ? TRACKS.find((track) => lessonNumber(track.id, id)) : undefined;
    return now ? namedLesson(now.id, id!) : null;
  }
  const n = /^\d+$/.test(raw) ? Number(raw) : (lessonNumber(trackId, raw) ?? NaN);
  const track = getTrack(trackId);
  const lesson = getLesson(trackId, n);
  return track && lesson ? { track, lesson, n } : null;
}

/** A lesson's lasting address, by its stable id: what a link from outside the app uses. */
export function lessonLink(trackId: string, id: string): string {
  return `/education/lesson/${encodeURIComponent(trackId)}/${encodeURIComponent(id)}`;
}

/** A lesson's own address. */
export function lessonHref(trackId: string, n: number): string {
  return `/education/lesson/${encodeURIComponent(trackId)}/${n}`;
}

/** A track's own address. */
export function trackHref(trackId: string): string {
  return `/education/tracks/${encodeURIComponent(trackId)}`;
}

/** The picture to show for a lesson: the first its cards draw, else none. */
export function lessonPicture(lesson: Pick<Lesson, 'cards'>): LessonPicture | undefined {
  for (const card of lesson.cards) if ((card.kind === 'idea' || card.kind === 'picture') && card.picture) return card.picture;
  return undefined;
}

/** How many lessons are written, across every track. */
export const LESSON_COUNT = TRACKS.reduce((sum, track) => sum + track.lessons.length, 0);
