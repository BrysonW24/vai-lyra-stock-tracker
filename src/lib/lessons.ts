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

/** A made-up line for a card's picture: the values, what a screen reader hears, and an optional dashed level. */
export type LessonPicture = { values: number[]; label: string; level?: number };

export type LessonCardData =
  /** One idea: a small label, the big line, up to three short lines, and an optional made-up picture. */
  | { kind: 'idea'; label: string; line: string; lines: string[]; picture?: LessonPicture }
  /** One question with two or three answers, each with the one line that says why. */
  | { kind: 'question'; line: string; answers: Array<{ value: string; label: string; why: string }>; right: string };

export interface Lesson {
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
            picture: { values: [40, 38, 35, 33, 30, 29, 28.4, 28.2, 28.6, 29.4, 30.6], label: 'A made-up price line that falls, flattens, then turns up' },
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
            picture: { values: [44, 38, 33, 30, 29, 31, 34, 37, 40, 42], level: 30, label: 'A made-up RSI line that dips to 30, the dashed line, then rises to 42' },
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
];

export function getTrack(id: string): Track | undefined {
  return TRACKS.find((track) => track.id === id);
}

/** A lesson by its track and its number (1 is the first), or undefined when there is none. */
export function getLesson(trackId: string, n: number): Lesson | undefined {
  if (!Number.isInteger(n) || n < 1) return undefined;
  return getTrack(trackId)?.lessons[n - 1];
}

/** A lesson's own address. */
export function lessonHref(trackId: string, n: number): string {
  return `/education/lesson/${encodeURIComponent(trackId)}/${n}`;
}

/** A track's own address. */
export function trackHref(trackId: string): string {
  return `/education/tracks/${encodeURIComponent(trackId)}`;
}

/** How many lessons are written, across every track. */
export const LESSON_COUNT = TRACKS.reduce((sum, track) => sum + track.lessons.length, 0);
