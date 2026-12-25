/**
 * Small pictures drawn for a lesson's tile (learn-lessons-list-visual-b-v3.html), for lessons whose own picture says
 * too much to shrink. Each is one plain shape with no words and no numbers: the tile's title says which lesson it is,
 * so a colour never has to. A lesson not listed here shows its own picture small (`LessonThumb`).
 *
 * The key is the lesson's `id` in lessons.ts. Nothing here is a figure to read: the lesson has the real picture.
 */
export type TileInk = 'ink' | 'quiet' | 'rule' | 'one' | 'two' | 'accent' | 'positive' | 'negative' | 'panel';

/** One mark, drawn in order. Points are "x,y x,y"; a box is its left, top, width and height. `faint` is how much of a fill shows, 0 to 1. */
export type TilePart =
  | { line: string; ink: TileInk; thick?: number; dash?: string }
  | { area: string; ink: TileInk; faint?: number }
  | { box: [number, number, number, number]; ink: TileInk; faint?: number }
  | { dot: [number, number]; ink: TileInk };

/** `stretch` fills the tile's width on a sheet 100 by 40. Without it the sheet is 120 by 36 and keeps its shape, for dots and squares. */
export type TileSketch = { stretch?: boolean; parts: TilePart[] };

const DASH = '4 3';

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
};
