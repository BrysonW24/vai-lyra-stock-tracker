import { STRONG_SCORE, WATCH_SCORE } from '@/lib/score-bands';

/**
 * Learn's lessons (learn-lesson.html): short cards a thumb can tap through, one idea per card, one
 * question, then a win. Lessons are written here as data, in plain words, and served as they are: no
 * model writes or serves one. Every example is a made-up name or a made-up shape and says so; no lesson
 * is about a named share, and none says to buy or sell.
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
  /** Amounts side by side, each a share of `of`. */
  | { kind: 'amounts'; rows: Array<{ name: string; value: number; text: string }>; of: number }
);

/**
 * One answer to a lesson's question. As written it is a row of words. It can also be answered with a picture
 * (`LessonPictureAnswers`), in one of two ways, and every answer of a question takes the same way:
 * `picture` makes the answer a small picture to tap; `at` makes it a point on the question's own picture (`on`).
 * `label` stays in both: it is the button's spoken name. `shows` is the reply to a tap: the picture drawn again with the
 * mistake marked, under the `why`. Nothing about an answer is saved.
 */
export type LessonAnswerData = {
  value: string;
  label: string;
  why: string;
  picture?: LessonPicture;
  /** Where the point sits on the question's picture: hundredths of its width and of its height, from the top left. */
  at?: [x: number, y: number];
  shows?: LessonPicture;
};

export type LessonCardData =
  /** One idea: a small label, the big line, up to three short lines, and the picture it leads with. */
  | { kind: 'idea'; label: string; line: string; lines: string[]; picture?: LessonPicture }
  /** A short list under the big line: each row a name and one line, as the map of markets is drawn. */
  | { kind: 'list'; label: string; line: string; rows: Array<{ name: string; line: string }> }
  /**
   * One question with two or three answers, each with the one line that says why. With `on`, the answers are points to
   * tap on that one picture, and each needs its `at`.
   */
  | { kind: 'question'; line: string; answers: LessonAnswerData[]; right: string; on?: LessonPicture };

export interface Lesson {
  /**
   * A stable id, never reused or renamed: links from outside the app (the weekly note's "Worth exploring"
   * buttons) open a lesson by it, as /education/lesson/<track>/<id>, whatever its place in the track.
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
            line: 'Three shares cost $10 today: which one has turned up this week?',
            answers: [
              {
                value: 'up',
                label: 'Fell, then turned up',
                why: 'Same price as the others, but this one has turned up: that difference is momentum.',
                picture: {
                  kind: 'line',
                  points: [14, 13, 12, 11, 10.2, 9.6, 9.4, 9.5, 10],
                  marks: [14, 11, 8],
                  unit: '$',
                  days: ['Week 1', 'Week 5'],
                  label: 'A made-up price line that falls from $14 to about $9.40, then turns up to $10',
                  caption: 'Made-up shapes',
                },
              },
              {
                value: 'down',
                label: 'Rose, then turned down',
                why: 'It is at $10 too, but this week it is heading down.',
                picture: {
                  kind: 'line',
                  points: [8, 8.6, 9.4, 10.2, 10.8, 11, 10.9, 10.5, 10],
                  marks: [14, 11, 8],
                  unit: '$',
                  days: ['Week 1', 'Week 5'],
                  label: 'A made-up price line that rises from $8 to $11, then turns down to $10',
                  caption: 'Made-up shapes',
                },
                shows: {
                  kind: 'lines',
                  lines: [
                    { name: 'Your pick, heading down', points: [8, 8.6, 9.4, 10.2, 10.8, 11, 10.9, 10.5, 10] },
                    { name: 'Turned up', points: [14, 13, 12, 11, 10.2, 9.6, 9.4, 9.5, 10] },
                  ],
                  days: ['Week 1', 'Week 3', 'Week 5'],
                  label: 'Two made-up price lines that both end at $10: your pick is heading down, the other has turned up',
                  caption: 'Made-up shapes, in dollars',
                },
              },
              {
                value: 'flat',
                label: 'Flat all along',
                why: 'It sits at $10 and has not turned either way.',
                picture: {
                  kind: 'line',
                  points: [10, 10, 10.1, 10, 9.9, 10, 10, 10.1, 10],
                  marks: [14, 11, 8],
                  unit: '$',
                  days: ['Week 1', 'Week 5'],
                  label: 'A made-up price line that stays at about $10 for five weeks',
                  caption: 'Made-up shapes',
                },
              },
            ],
            right: 'up',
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
            lines: ['The level keeps climbing while the speed falls.', 'In a 2009 interview, investor Stanley Druckenmiller described watching the rate of change of the rate of change.'],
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
            line: 'This market rose every week: where is its rise slowest?',
            on: {
              kind: 'line',
              points: [100, 104, 107, 109, 110],
              marks: [110, 105, 100],
              days: ['Start', 'Week 2', 'Week 4'],
              label: 'A made-up market still rising, each week adding less: 4, 3, 2, then 1',
              caption: 'A made-up market',
            },
            answers: [
              { value: 'first', label: 'The first week', why: 'That week adds 4, the fastest of the four.', at: [11, 68] },
              { value: 'middle', label: 'The middle weeks', why: 'They add 3, then 2: slowing, but not yet the slowest.', at: [43, 24] },
              { value: 'last', label: 'The last week', why: 'It adds only 1: the level still climbs while the speed falls.', at: [74, 12] },
            ],
            right: 'last',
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
            line: 'In a 2009 interview, Stanley Druckenmiller described the same habit.',
            lines: [
              'He described looking at 272 charts a night: stock groups, commodities, currencies and bond markets, daily, weekly and monthly.',
              'He said most of his ideas started from fundamentals, with the charts as the check.',
              'He said he would not invest on a chart alone.',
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
];

export function getTrack(id: string): Track | undefined {
  return TRACKS.find((track) => track.id === id);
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
export function lessonPicture(lesson: Lesson): LessonPicture | undefined {
  for (const card of lesson.cards) if (card.kind === 'idea' && card.picture) return card.picture;
  return undefined;
}

/** How many lessons are written, across every track. */
export const LESSON_COUNT = TRACKS.reduce((sum, track) => sum + track.lessons.length, 0);
