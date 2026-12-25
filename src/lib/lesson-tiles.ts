/**
 * Small pictures drawn for a lesson's tile (learn-lessons-list-visual-d-v3.html), for lessons whose own picture says
 * too much to shrink. Each is one plain shape with no words and no numbers: the tile's title says which lesson it is,
 * so a colour never has to. A lesson not listed here shows its own picture small (`LessonThumb`).
 *
 * The key is the lesson's `id` in lessons.ts. Nothing here is a figure to read: the lesson has the real picture.
 */
export type TileInk = 'ink' | 'quiet' | 'rule' | 'one' | 'two' | 'accent' | 'positive' | 'negative' | 'panel' | 'well';

/** One mark, drawn in order. Points are "x,y x,y"; a box is its left, top, width and height. `faint` is how much of a fill shows, 0 to 1. */
export type TilePart =
  | { line: string; ink: TileInk; thick?: number; dash?: string }
  | { area: string; ink: TileInk; faint?: number }
  | { box: [number, number, number, number]; ink: TileInk; faint?: number }
  | { dot: [number, number]; ink: TileInk; /** A ring in the colour, empty inside: something waiting. */ hollow?: boolean };

/** `stretch` fills the tile's width on a sheet 100 by 40. Without it the sheet is 120 by 36 and keeps its shape, for dots and squares. */
export type TileSketch = { stretch?: boolean; parts: TilePart[] };

const DASH = '4 3';

/** Where nothing is made and nothing is lost. */
const NOUGHT: TilePart = { line: '4,20 116,20', ink: 'rule', dash: '3 3' };

/** Three rows of eight equal companies, one of them red. */
const BASKET: TilePart[] = Array.from({ length: 24 }, (_, place) => ({
  box: [0.7 + 12.5 * (place % 8), 0.9 + 13.33 * Math.floor(place / 8), 11.1, 11.53],
  ink: place === 11 ? 'negative' : 'one',
}));

/** One building with two windows a floor. `yours` is the one window in blue, by its place from the top left. */
const building = (left: number, top: number, wide: number, high: number, floors: number, yours?: number): TilePart[] => {
  const floor = high / floors;
  return [
    { box: [left, top, wide, high], ink: 'quiet' },
    ...Array.from({ length: floors * 2 }, (_, place): TilePart => ({
      box: [left + wide * (place % 2 === 0 ? 0.12 : 0.62), top + floor * (Math.floor(place / 2) + 0.26), wide * 0.26, floor / 2],
      ink: place === yours ? 'one' : 'panel',
    })),
  ];
};

export const LESSON_TILES: Record<string, TileSketch> = {
  // How markets behave, 1 to 5 (learn-lesson-tiles-markets-1-5-v3.html): each lesson's picture with the words off.
  // A rising line with its dips marked.
  'corrections-are-normal': {
    parts: [
      { line: '4,30 18,24 26,28 42,19 52,24 70,13 80,18 98,8 106,12 116,5', ink: 'ink', thick: 2 },
      { dot: [26, 28], ink: 'two' },
      { dot: [52, 24], ink: 'two' },
      { dot: [80, 18], ink: 'two' },
      { dot: [106, 12], ink: 'two' },
    ],
  },
  // A fall below a dashed level, and back above it.
  'bear-markets-end': {
    parts: [
      { line: '4,12 116,12', ink: 'rule', dash: '3 3' },
      { line: '4,22 30,12 56,31 74,24 96,12 116,5', ink: 'ink', thick: 2 },
      { dot: [30, 12], ink: 'ink' },
      { dot: [96, 12], ink: 'one' },
    ],
  },
  // A line that forks three ways.
  'nobody-can-call-it': {
    parts: [
      { line: '62,3 62,33', ink: 'rule', dash: '3 3' },
      { line: '4,24 20,20 34,22 48,16 62,18', ink: 'ink', thick: 2 },
      { line: '62,18 90,10 116,5', ink: 'one', thick: 2, dash: DASH },
      { line: '62,18 116,18', ink: 'quiet', thick: 2, dash: DASH },
      { line: '62,18 90,26 116,31', ink: 'two', thick: 2, dash: DASH },
      { dot: [62, 18], ink: 'ink' },
    ],
  },
  // A tall bar, a short bar and a dashed bar.
  'the-cost-of-sitting-out': {
    parts: [
      { box: [24, 5, 18, 28], ink: 'one' },
      { box: [51, 20, 18, 13], ink: 'two' },
      { line: '78,3 96,3 96,33 78,33 78,3', ink: 'quiet', dash: '3 3' },
      { line: '14,33 106,33', ink: 'rule' },
    ],
  },
  // Three curves fanning apart.
  'fees-compound-against-you': {
    parts: [
      { line: '4,31 40,28 70,22 95,13 116,3', ink: 'one', thick: 2 },
      { line: '4,31 40,29 70,24.5 95,18 116,11', ink: 'two', thick: 2 },
      { line: '4,31 40,29.5 70,26.5 95,22 116,17', ink: 'ink', thick: 2 },
    ],
  },
  // How markets behave, 6 to 10 (learn-lessons-markets-6-10-b-v3.html): each lesson's picture with the words off.
  // Dots round one line, most of them under it.
  'active-or-index': {
    parts: [
      { line: '4,13 116,13', ink: 'ink', thick: 1.5 },
      { dot: [48, 6], ink: 'one' },
      { dot: [92, 6], ink: 'one' },
      ...[[16, 21], [36, 21], [56, 21], [76, 21], [96, 21], [26, 30], [46, 30], [66, 30], [86, 30], [106, 30]].map(([x, y]): TilePart => ({ dot: [x!, y!], ink: 'quiet' })),
    ],
  },
  // Who pays, through the adviser, to you.
  'who-gives-you-advice': {
    parts: [
      { line: '34,18 48,18', ink: 'quiet', thick: 1.5 },
      { line: '72,18 86,18', ink: 'quiet', thick: 1.5 },
      { box: [8, 9, 26, 18], ink: 'accent' },
      { box: [48, 9, 24, 18], ink: 'quiet' },
      { box: [86, 9, 26, 18], ink: 'one' },
    ],
  },
  // The gain a loss needs, steeper as the loss grows.
  'four-rules-that-last': {
    parts: [
      { line: '4,33 116,33', ink: 'rule' },
      { line: '4,33 32,31.1 60,28 74,25.5 88,21.5 95,18.4 102,14 109,8 114,3', ink: 'one', thick: 2 },
      { dot: [32, 31.1], ink: 'ink' },
      { dot: [74, 25.5], ink: 'ink' },
      { dot: [109, 8], ink: 'ink' },
    ],
  },
  // A fall and a climb back, with money added at even steps.
  'the-plan-for-a-fall': {
    parts: [
      { line: '4,21 116,21', ink: 'rule', dash: '3 3' },
      { line: '4,10 23,6 38,16 54,31 72,26 91,17 116,8', ink: 'ink', thick: 2 },
      { dot: [23, 6], ink: 'one' },
      { dot: [38, 16], ink: 'one' },
      { dot: [54, 31], ink: 'one' },
      { dot: [72, 26], ink: 'one' },
      { dot: [91, 17], ink: 'one' },
    ],
  },
  // A short fall beside the long rise it sits at the end of.
  'your-brain-is-the-risk': {
    parts: [
      { line: '4,5 14,9 22,8 32,19 42,24 50,32', ink: 'negative', thick: 2 },
      { line: '60,4 60,32', ink: 'rule' },
      { line: '70,32 78,28 86,17 94,16 102,17 108,7 113,5 116,12', ink: 'one', thick: 2 },
    ],
  },
  // Each step up is a bigger trade.
  'revenge-trades': { stretch: true, parts: [{ line: '0,32 32,32 32,22 66,22 66,6 100,6', ink: 'ink', thick: 2 }] },
  // Two paths apart, and the gap between them.
  'sitting-on-your-hands': {
    stretch: true,
    parts: [
      { area: '0,20 100,6 100,34', ink: 'negative', faint: 0.16 },
      { line: '0,20 30,17 60,12 100,6', ink: 'positive', thick: 2 },
      { line: '0,20 30,25 60,30 100,34', ink: 'ink', thick: 2 },
    ],
  },
  // Above its mark for weeks, then under it.
  'what-rsi-is-saying': {
    parts: [
      { line: '4,16 116,16', ink: 'rule', dash: '3 3' },
      { line: '4,22 18,11 34,8 50,5 66,8 82,5 98,9 116,26', ink: 'one', thick: 2 },
      { dot: [116, 26], ink: 'two' },
    ],
  },
  // Two lines, and where they cross.
  'what-macd-is-saying': {
    parts: [
      { line: '4,8 24,15 46,22 66,24 84,19 100,17 116,13', ink: 'two', thick: 2, dash: DASH },
      { line: '4,12 24,22 46,29 66,30 84,19 100,10 116,4', ink: 'one', thick: 2 },
      { dot: [84, 19], ink: 'ink' },
    ],
  },
  // A year, with today boxed at its end.
  'which-chart-to-read': {
    parts: [
      { line: '4,31 18,27 30,29 44,22 58,18 70,20 84,12 98,8 108,5 114,9', ink: 'one', thick: 2 },
      { box: [104, 1, 13, 13], ink: 'two', faint: 0.25 },
      { line: '104,1 117,1 117,14 104,14 104,1', ink: 'two' },
    ],
  },
  // Quiet, then one of two ways.
  'earnings-day': {
    parts: [
      { line: '4,18 24,17 44,19 66,18', ink: 'ink', thick: 2 },
      { line: '66,18 84,5 116,4', ink: 'one', thick: 2, dash: DASH },
      { line: '66,18 84,31 116,32', ink: 'two', thick: 2, dash: DASH },
    ],
  },
  // What was expected beside what was not.
  'rate-decisions': {
    parts: [
      { line: '20,34 100,34', ink: 'rule' },
      { box: [34, 30, 20, 4], ink: 'one' },
      { box: [66, 3, 20, 31], ink: 'two' },
    ],
  },
  // One step down.
  'ex-dividend-dates': {
    parts: [
      { line: '4,9 60,9', ink: 'ink', thick: 2.5 },
      { line: '60,27 116,27', ink: 'ink', thick: 2.5 },
      { line: '60,9 60,27', ink: 'two', thick: 2.5 },
    ],
  },
  // A climb to the day, then a slip.
  'before-and-after': {
    parts: [
      { line: '4,30 26,27 46,21 64,13 76,5 90,17 104,19 116,18', ink: 'ink', thick: 2 },
      { dot: [76, 5], ink: 'two' },
    ],
  },
  // A score turned into four written lines.
  'from-a-score-to-a-plan': {
    parts: [
      { box: [8, 6, 24, 24], ink: 'one', faint: 0.2 },
      { line: '8,6 32,6 32,30 8,30 8,6', ink: 'one' },
      { line: '40,18 54,18', ink: 'ink', thick: 2 },
      { line: '49,13 54,18 49,23', ink: 'ink', thick: 2 },
      ...[6, 14, 22, 30].map((down): TilePart => ({ line: `64,${down} 112,${down}`, ink: 'ink', thick: 3 })),
    ],
  },
  // Down to a level chosen before.
  entry: {
    parts: [
      { line: '4,26 116,26', ink: 'one', thick: 1.5, dash: DASH },
      { line: '4,8 18,4 36,10 54,15 72,20 88,24 100,26 116,20', ink: 'ink', thick: 2 },
      { dot: [100, 26], ink: 'one' },
    ],
  },
  // Three boxes of one area: more money with a near exit, less with a far one.
  size: { stretch: true, parts: [{ box: [0, 30.8, 60, 7.2], ink: 'negative' }, { box: [62, 20, 24, 18], ink: 'negative' }, { box: [88, 2, 12, 36], ink: 'negative' }] },
  // The price reaches the entry, then twice as much above it as below.
  'level-and-exit': {
    stretch: true,
    parts: [
      { line: '1,9 14,20 28,35 36,38 47,25.8', ink: 'ink', thick: 2 },
      { box: [52, 1, 48, 24], ink: 'positive' },
      { box: [52, 26.6, 48, 12.4], ink: 'negative' },
    ],
  },
  // Four trades: up or down is the money, the colour is the decision.
  review: {
    stretch: true,
    parts: [
      { box: [2, 2, 20, 17], ink: 'one' },
      { box: [25, 21, 20, 17], ink: 'one' },
      { box: [55, 2, 20, 17], ink: 'accent' },
      { box: [78, 21, 20, 17], ink: 'accent' },
      { line: '0,20 100,20', ink: 'quiet' },
    ],
  },
  etfs: { stretch: true, parts: BASKET },
  // The loan out, ten yearly payments, the loan back.
  bonds: {
    stretch: true,
    parts: [
      { box: [0, 2, 18, 36], ink: 'quiet' },
      { box: [82, 2, 18, 36], ink: 'one' },
      ...Array.from({ length: 10 }, (_, year): TilePart => ({ box: [22.3 + 5.9 * year, 34.8, 2.2, 3.2], ink: 'one' })),
    ],
  },
  // How far shop prices rose, and what the deposit made on top.
  'term-deposits': { stretch: true, parts: [{ area: '0,39 100,39 100,12', ink: 'quiet' }, { area: '0,39 100,12 100,3', ink: 'one' }] },
  // Many buildings, one small piece of them yours.
  reits: { stretch: true, parts: [...building(0, 15, 21, 24, 2), ...building(25, 1, 21, 38, 3, 3), ...building(50, 15, 21, 24, 2), ...building(75, 6, 25, 33, 3)] },
  // Up with the share, part of the way down with its currency.
  currencies: {
    stretch: true,
    parts: [
      { line: '0,37 100,37', ink: 'quiet', dash: '3 3' },
      { line: '2,37 50,4', ink: 'positive', thick: 3 },
      { line: '50,4 98,23.8', ink: 'negative', thick: 3 },
    ],
  },
  // The price, and two averages of it that cross.
  'moving-averages': {
    parts: [
      { line: '4,24 14,28 24,21 34,25 44,17 54,20 64,12 74,15 84,8 94,11 104,5 116,7', ink: 'quiet', thick: 1.5 },
      { line: '4,22 40,22 80,17 116,13', ink: 'two', thick: 2 },
      { line: '4,27 40,23 80,12 116,7', ink: 'one', thick: 2 },
      { dot: [52.5, 20.4], ink: 'ink' },
    ],
  },
  // Still rising, and slower each week.
  momentum: { parts: [{ line: '4,32 16,22 30,14 46,9 64,6.5 84,5.2 100,4.6 116,4.2', ink: 'one', thick: 2.5 }] },
  // A band that is narrow, then wide.
  'bollinger-bands': {
    parts: [
      { area: '4,14 30,14 52,13 70,9 90,5 116,3 116,33 90,31 70,27 52,23 30,22 4,22', ink: 'one', faint: 0.18 },
      { line: '4,18 18,17 30,19 44,18 56,16 68,21 80,12 92,24 104,14 116,20', ink: 'ink', thick: 2 },
    ],
  },
  // Under the lower mark, and staying there.
  'overbought-and-oversold': {
    parts: [
      { line: '4,8 116,8', ink: 'quiet', dash: '3 3' },
      { line: '4,26 116,26', ink: 'quiet', dash: '3 3' },
      { line: '4,12 20,15 36,19 52,24 64,29 78,31 92,30 104,32 116,30', ink: 'one', thick: 2 },
      { dot: [57, 26], ink: 'two' },
    ],
  },
  // Two lines, and the gap between them.
  'macd-in-one-picture': {
    parts: [
      { area: '4,28 30,22 60,13 90,7 116,4 116,20 90,21 60,23 30,26', ink: 'one', faint: 0.22 },
      { line: '4,28 30,22 60,13 90,7 116,4', ink: 'one', thick: 2 },
      { line: '4,28 30,26 60,23 90,21 116,20', ink: 'two', thick: 2, dash: DASH },
    ],
  },
  // The price up to today, and a blank after it.
  'what-an-indicator-cannot-tell-you': {
    parts: [
      { line: '4,26 16,22 28,24 40,17 52,19 64,12 72,14', ink: 'ink', thick: 2 },
      { line: '72,3 72,33', ink: 'quiet', dash: '3 3' },
      { box: [78, 4, 38, 28], ink: 'well' },
      { line: '78,4 116,4 116,32 78,32 78,4', ink: 'quiet', dash: '3 3' },
    ],
  },
  // One order at the price now, and one waiting at a level.
  'order-types': {
    parts: [
      { line: '4,26 116,26', ink: 'one', thick: 1.5, dash: DASH },
      { line: '4,14 22,9 40,13 58,8 76,12 90,10', ink: 'ink', thick: 2 },
      { dot: [90, 10], ink: 'ink' },
      { dot: [104, 26], ink: 'one', hollow: true },
    ],
  },
  // A price that jumps down past its stop.
  'stops-and-stop-limits': {
    parts: [
      { line: '4,18 116,18', ink: 'one', thick: 1.5, dash: DASH },
      { line: '4,6 22,9 40,8 58,12', ink: 'ink', thick: 2 },
      { line: '58,12 58,30', ink: 'two', thick: 2, dash: '3 3' },
      { line: '58,30 78,28 98,31 116,29', ink: 'ink', thick: 2 },
    ],
  },
  // The next three are one picture read three ways: what is made as the price rises, with a dot where it is nought.
  'short-selling': { parts: [NOUGHT, { line: '4,4 116,34', ink: 'ink', thick: 2.5 }, { dot: [63.7, 20], ink: 'two' }] },
  'options-a-call': { parts: [NOUGHT, { line: '4,28 58,28 116,4', ink: 'ink', thick: 2.5 }, { dot: [77.3, 20], ink: 'two' }] },
  'options-a-put': { parts: [NOUGHT, { line: '4,4 62,28 116,28', ink: 'ink', thick: 2.5 }, { dot: [42.7, 20], ink: 'two' }] },
  // The same fall, with your own money and with borrowed money on top.
  'margin-loans': {
    parts: [
      { line: '4,6 116,14', ink: 'ink', thick: 2.5 },
      { line: '4,6 116,32', ink: 'two', thick: 2.5 },
      { dot: [4, 6], ink: 'ink' },
    ],
  },
  // A small zigzag, and a bigger one that ends lower.
  'leveraged-and-inverse-funds': {
    parts: [
      { line: '4,16 22,12 40,16 58,12 76,16 94,12 116,16', ink: 'ink', thick: 2 },
      { line: '4,16 22,6 40,18 58,9 76,22 94,14 116,27', ink: 'two', thick: 2, dash: DASH },
    ],
  },
  // What a sold call makes without the share: a little, then a loss that keeps growing.
  'options-selling-a-call': { parts: [NOUGHT, { line: '4,14 58,14 116,34', ink: 'ink', thick: 2.5 }, { dot: [75.4, 20], ink: 'two' }] },
  // A deposit settled day by day until it is under nought.
  futures: {
    parts: [
      { box: [8, 8, 16, 12], ink: 'one' },
      { box: [32, 5, 16, 15], ink: 'one' },
      { box: [56, 11, 16, 9], ink: 'one' },
      { box: [80, 17, 16, 3], ink: 'one' },
      { box: [104, 20, 12, 5], ink: 'negative' },
      NOUGHT,
    ],
  },
  // A small deposit at the start of a much larger position.
  cfds: { parts: [{ box: [4, 12, 112, 12], ink: 'rule' }, { box: [4, 12, 22, 12], ink: 'one' }] },
  // One profit: the tax already paid on it, and what is paid out.
  'dividends-and-franking': { parts: [{ box: [4, 12, 34, 12], ink: 'quiet' }, { box: [38, 12, 78, 12], ink: 'one' }] },
  // The same gain twice: all of it, and half of it.
  'tax-on-a-sale': { parts: [{ box: [4, 6, 112, 9], ink: 'one' }, { box: [4, 21, 56, 9], ink: 'one' }, { box: [60, 21, 56, 9], ink: 'rule' }] },
};
