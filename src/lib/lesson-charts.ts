import type { Sketch, SketchPart } from '@/components/education/LessonSketch';

/**
 * The chart-reading lessons' pictures (learn-lessons-new-charts-v3.html), as sketches for lessons.ts. Every price is made
 * up. The averages, RSI and MACD were worked out from those prices with the standard sums, so each picture is true to
 * its own figures. The lists are heights as the drawing has them: 0 is the top of its panel and 100 the bottom.
 */

/** Weeks 0 to 12. */
const MOMENTUM = [83.3, 75, 66.7, 58.3, 50, 41.7, 33.3, 27.8, 25, 22.2, 19.4, 18.1, 16.7];

/** A year of closes, every second day. */
const YEAR_PRICE = [58.3, 57.7, 57.4, 60.9, 60.2, 61.2, 61.7, 63.1, 64.9, 67.6, 66.2, 68.8, 68.4, 69.7, 71.5, 70.8, 71.8, 75.5, 74.9, 76.8, 76.2, 77, 79, 79.9, 81.2, 83.5, 82.2, 84.6, 86.3, 85.8, 89.1, 86.9, 86.3, 84.5, 83.8, 84.4, 84.2, 82.2, 80.4, 79.3, 78.5, 80, 79, 77.1, 75.6, 76.5, 74, 75.3, 72, 72.5, 71.8, 70.8, 68.7, 69.9, 68.5, 67.3, 67, 64.7, 66.4, 66.1, 62.8, 63.2, 63.5, 60, 59.8, 61.1, 58.5, 58.9, 59, 58.2, 56.9, 55.1, 54.9, 53.5, 53.9, 51.5, 49.8, 49, 48.7, 47.2, 48.7, 48.3, 44.9, 46.7, 45.8, 42.7, 42, 42.8, 43.6, 40.1, 38.1, 39.2, 38.4, 38.9, 38.5, 35.8, 35, 35.8, 32.2, 31, 34, 31.4, 31.2, 29.6, 28.4, 27.2, 28.7, 25.4, 27, 24.8, 22.3, 22.4, 21.9, 21.2, 18.7, 21.2, 18.2, 17, 15.9, 16, 14.9, 14.3, 15.3, 16, 12.3, 13.4];

/** Its 20-day average, every fifth day. */
const YEAR_20 = [51.8, 54.3, 57.2, 59.5, 62.2, 64.8, 67.1, 69.9, 72.2, 74.7, 77.4, 79.7, 82.5, 84.5, 85.4, 85.3, 83.6, 81.7, 79.6, 77.4, 75.6, 73.5, 71.5, 69.5, 67.6, 65.7, 63.8, 62, 60, 58.2, 56.1, 54, 51.7, 49.5, 47.5, 45.7, 43.7, 41.8, 40.1, 38.3, 36.3, 34.2, 31.9, 29.7, 28, 25.9, 23.7, 21.4, 18.9, 17.3, 15.6];

/** Its 50-day average, every fifth day. */
const YEAR_50 = [43.6, 46.3, 49, 51.6, 54.3, 56.9, 59.5, 62.1, 64.7, 67.2, 69.8, 72.2, 74.8, 77.2, 79.1, 80.4, 81.4, 81.9, 82, 81.5, 80.7, 79.4, 77.6, 75.5, 73.6, 71.6, 69.7, 67.7, 65.8, 63.8, 61.9, 59.9, 57.9, 55.8, 53.9, 51.9, 49.8, 47.8, 45.9, 43.9, 41.9, 39.9, 37.9, 36, 34, 32, 29.9, 27.8, 25.6, 23.5, 21.6];

/** Its 200-day average, every fifth day. */
const YEAR_200 = [33.6, 34.3, 35.1, 35.9, 36.8, 37.7, 38.7, 39.8, 41, 42.2, 43.4, 44.8, 46.2, 47.6, 49, 50.3, 51.5, 52.7, 53.9, 54.9, 56, 57, 58, 58.9, 59.8, 60.6, 61.4, 62.1, 62.8, 63.4, 64, 64.5, 64.8, 65, 65.2, 65.2, 65.1, 64.9, 64.6, 64.1, 63.5, 62.8, 62, 61.1, 60.1, 59, 57.7, 56.3, 54.8, 53.2, 51.5];

/** Three months of closes, every day. */
const FALL_PRICE = [14.4, 12.8, 10.4, 14, 14.8, 13, 14.4, 13.1, 14.9, 10.5, 10.2, 14.7, 16.7, 19.4, 17.4, 19.9, 23.1, 27.8, 29.8, 28.6, 33.6, 33, 36.4, 40.4, 41.5, 38.7, 42.4, 41.5, 41.9, 44.4, 44.7, 43.7, 45.2, 46.9, 47.6, 48.9, 49.7, 49.4, 52.1, 50.1, 53.5, 54.5, 52, 57.1, 56.1, 56.2, 57.5, 56.5, 58, 59.5, 62.5, 59, 62.5, 63.3, 64.7, 65.5, 66.7, 67.4, 65.9, 68.2, 68.1, 68.3, 71.5, 69.5, 72.5, 70.9, 71.3, 73.8, 75.1, 75.2, 74.5];

/** RSI worked out from them. */
const FALL_RSI = [48.7, 46, 42.2, 49, 50.4, 47.3, 49.8, 47.5, 51.1, 43.6, 43, 51.5, 54.6, 58.5, 54.8, 58.4, 62.6, 67.7, 69.6, 67.1, 71.8, 70.5, 73.4, 76.3, 77.1, 71, 73.9, 71.9, 72.2, 74.4, 74.6, 72.2, 73.6, 75.2, 75.9, 77, 77.8, 76.6, 79.2, 72.6, 76.1, 77.1, 69.7, 74.9, 72.3, 72.4, 73.8, 71, 72.8, 74.4, 77.4, 67.6, 71.5, 72.3, 73.7, 74.6, 75.8, 76.4, 71.7, 74.4, 74.1, 74.3, 77.8, 71.2, 74.7, 69.8, 70.4, 73.4, 74.9, 74.9, 72.4];

/** The 12-day average of a price, every second day. */
const FAST = [54.9, 55.2, 55.9, 56.6, 57.8, 58.9, 60.3, 61.9, 63.4, 64.7, 65.8, 67, 68.6, 70.2, 71.7, 73.5, 74.8, 76.4, 77.8, 79.1, 80.8, 81.4, 81.1, 80.7, 79.4, 78, 75.9, 74, 72, 69.9, 67.8, 65.9, 63.3, 60.7, 58.5, 56.1, 54.1, 52, 49.9, 47.5, 45.2, 42.7, 40.5, 38, 35.4, 33.1, 30.7, 28.3, 26.3, 23.7, 21.1];

/** The 26-day average of the same price. */
const SLOW = [55.1, 55.3, 55.6, 56, 56.7, 57.4, 58.3, 59.4, 60.5, 61.6, 62.6, 63.6, 64.9, 66.2, 67.5, 69, 70.3, 71.8, 73.1, 74.4, 75.9, 76.9, 77.5, 77.7, 77.5, 77.1, 76.2, 75.2, 74, 72.7, 71.2, 69.8, 67.9, 66, 64.1, 62.1, 60.3, 58.3, 56.4, 54.3, 52.1, 49.9, 47.8, 45.5, 43.1, 40.9, 38.5, 36.2, 34.1, 31.7, 29.2];

/** The first less the second, on its own scale with nought at 50. */
const MACD = [48.8, 49.7, 51.6, 53, 55.6, 57.3, 59.7, 62.4, 64.2, 65.5, 66, 66.5, 68.1, 69.5, 70.3, 71.8, 71.9, 72.8, 72.9, 72.8, 73.7, 71.8, 68, 64.3, 59.2, 54.4, 48.8, 44.3, 40.1, 36.3, 33.3, 30.8, 27.4, 24.2, 22.4, 20.5, 19.8, 18.9, 18.3, 17, 15.9, 14.7, 14.4, 13.2, 12.1, 11.9, 11.4, 11.1, 11.9, 10.8, 10];

/** Closes up to today. */
const SO_FAR = [82.5, 82.5, 82.1, 77.2, 78.3, 76.9, 76.8, 77, 74.3, 74.4, 72.4, 72.3, 70.5, 72, 72.9, 72.2, 68, 70.6, 66.9, 66.3, 68.9, 63.7, 67.5, 61.6, 61, 64.1, 60.1, 59.3, 62.4, 58.1, 60.8, 55, 55.7, 53, 58.2, 55.7, 53, 52.3, 54.3, 48.8, 48.3, 51.2, 51.5, 47.2, 48.2, 45.6, 46, 45.9, 47.7, 46.2, 43.1, 40.5, 41.8, 38.8, 39.5, 36.2, 37.1, 38.7, 39.2, 39, 38.4, 31.6, 30.7, 30.9, 34.9, 30, 33.2, 26.7, 27.7, 26.2, 26.4];

/** Six months of closes in dollars, every day. */
const BAND_PRICE = [193.25, 194.45, 194.4, 194.05, 195.55, 194.75, 194.55, 195, 196.4, 195.85, 194.45, 194.9, 194.65, 194.45, 194.75, 194.95, 195.15, 194.95, 195.75, 196.7, 196.75, 196.5, 197, 197.35, 196.75, 196.55, 197.2, 197.2, 197.05, 197.2, 197.2, 197.25, 196.15, 197.25, 197.4, 196.95, 197.55, 197.8, 197.85, 198.5, 199.9, 200.3, 201.3, 202.65, 202.1, 201.8, 202.35, 201.3, 201.2, 202.05, 202.75, 203.15, 202, 203.5, 203.9, 206.55, 208.3, 202.35, 197.5, 193.6, 199.75, 197, 196.3, 195.5, 197.4, 199.05, 200, 195.85, 185.7, 186.25, 187.1, 190.9, 190.6, 188.75, 190.05, 185.25, 182.15, 179.25, 180.1, 186.2, 188.55, 192.15, 192.9, 193.85, 192.45, 191.6, 184, 180.45, 176.75, 179.15, 181.1, 184.5, 189.15, 188.25, 191.55, 197.75, 197.75, 201.4, 200.9, 195.5, 195.95, 193.35, 193.7, 192.3, 193.35, 186.55, 192.95, 197.3, 196.2, 193.3, 193.35, 195.55, 196.95, 198.3, 191.85, 188.35, 192.5, 193.35, 188.5, 185.9];

/** Their 20-day average. */
const BAND_MIDDLE = [191.7, 191.85, 192, 192.1, 192.35, 192.55, 192.75, 192.95, 193.2, 193.45, 193.6, 193.7, 193.85, 194, 194.15, 194.3, 194.5, 194.6, 194.75, 194.95, 195.1, 195.25, 195.35, 195.5, 195.6, 195.65, 195.8, 195.9, 195.95, 196, 196.15, 196.25, 196.35, 196.5, 196.6, 196.7, 196.85, 196.95, 197.1, 197.15, 197.35, 197.5, 197.75, 198, 198.25, 198.55, 198.8, 199, 199.2, 199.45, 199.7, 200, 200.3, 200.6, 200.95, 201.4, 201.95, 202.2, 202.15, 201.9, 201.9, 201.75, 201.5, 201.15, 200.9, 200.75, 200.65, 200.4, 199.6, 198.8, 198.05, 197.4, 196.85, 196.1, 195.45, 194.35, 193.05, 191.9, 191.05, 190.65, 190.1, 189.85, 189.7, 189.6, 189.35, 189, 188.2, 187.4, 186.95, 186.6, 186.3, 186, 185.9, 185.9, 185.95, 186.6, 187.4, 188.5, 189.5, 190, 190.35, 190.4, 190.45, 190.4, 190.45, 190.15, 190.6, 191.45, 192.45, 193.15, 193.75, 194.3, 194.7, 195.2, 195.2, 194.75, 194.5, 194.1, 193.45, 193];

/** Two standard deviations of the same 20 days: the band is this far each side of the average. */
const BAND_HALF = [1.5, 1.93, 2.22, 2.35, 2.75, 2.83, 2.8, 2.82, 3.05, 3.05, 3.03, 2.97, 2.9, 2.78, 2.6, 2.35, 1.95, 1.75, 1.6, 1.55, 1.52, 1.62, 1.75, 1.83, 1.93, 1.93, 1.95, 2, 2.05, 2.12, 2.05, 2.03, 1.9, 1.72, 1.57, 1.38, 1.22, 0.92, 0.82, 1.03, 1.53, 1.97, 2.55, 3.33, 3.72, 3.92, 4.2, 4.28, 4.3, 4.35, 4.45, 4.55, 4.25, 4.23, 4.17, 4.42, 5, 4.62, 4.67, 5.82, 5.82, 6.15, 6.6, 7.1, 7.25, 7.28, 7.25, 7.52, 9.85, 11.37, 12.3, 12.43, 12.6, 12.67, 12.43, 12.05, 11.37, 12.05, 12.78, 12.9, 12.2, 11.85, 11.57, 11.42, 10.95, 10.08, 8.93, 8.8, 9.93, 10.52, 10.78, 10.6, 10.47, 10.45, 10.6, 11.75, 12.52, 13.35, 13.82, 13.95, 14.17, 14.22, 14.25, 14.17, 14.22, 14.32, 14.08, 13.52, 11.85, 10.17, 8.55, 7.43, 7.1, 6.65, 6.6, 7.15, 7.05, 6.32, 5.95, 6.7];

/** A panel on the sheet: its left, top, width and height. */
type Panel = [left: number, top: number, wide: number, high: number];

const WHOLE: Panel = [0, 4, 250, 140];
/** Two panels under each other, the lower one lower. */
const UPPER: Panel = [0, 4, 250, 92];
const LOWER: Panel = [0, 108, 250, 80];
const beside = ([, top, , high]: Panel): Panel => [24, top, 226, high];

const round = (value: number) => Math.round(value * 10) / 10;
const across = ([left, , wide]: Panel, share: number) => round(left + (wide * share) / 100);
const down = ([, top, , high]: Panel, height: number) => round(top + (high * height) / 100);

/** Heights spread evenly over a panel, or over the part of it up to `to`, as "x,y x,y". */
const along = (heights: readonly number[], panel: Panel, to = 100) => heights.map((height, place) => `${across(panel, (place / (heights.length - 1)) * to)},${down(panel, height)}`).join(' ');
const backwards = (points: string) => points.split(' ').reverse().join(' ');
const level = (height: number, panel: Panel, dash?: string): SketchPart => ({ line: `${across(panel, 0)},${down(panel, height)} ${across(panel, 100)},${down(panel, height)}`, ink: dash ? 'quiet' : 'grid', dash });
/** Words on a dark tag, in the middle of it. */
const tag = (says: string, [left, top, wide]: [left: number, top: number, wide: number]): SketchPart[] => [
  { box: [left, top, wide, 22], round: 6, fill: 'ink' },
  { says, at: [left + wide / 2, top + 15], lean: 'middle', tone: 'panel' },
];
/** Dates along the foot: the first at the left, the last at the right, and one between them. */
const feet = ([first, middle, last]: [string, string, string], y: number, at = 125): SketchPart[] => [
  { says: first, at: [0, y], look: 'quiet' },
  { says: middle, at: [at, y], lean: 'middle', look: 'quiet' },
  { says: last, at: [250, y], lean: 'end', look: 'quiet' },
];

/** One rise, fast at first and slow at the end: the first and last four weeks shaded from where each began. */
export const MOMENTUM_PICTURE: Sketch = ((): Sketch => {
  const line = along(MOMENTUM, WHOLE);
  const weeks = line.split(' ');
  const part = (from: number, to: number): SketchPart => ({ shape: [...weeks.slice(from, to + 1), `${weeks[to]!.split(',')[0]},${weeks[from]!.split(',')[1]}`].join(' '), fill: 'one', faint: 0.16 });
  return {
    size: [256, 166],
    parts: [
      ...[27.8, 55.6, 83.3].map((height) => level(height, WHOLE)),
      part(0, 4),
      part(8, 12),
      { line, ink: 'ink', thick: 2 },
      { dot: [250, down(WHOLE, MOMENTUM[12]!)], ink: 'ink' },
      ...tag('First 4 weeks: up $12', [0, 14, 140]),
      ...tag('Last 4 weeks: up $3', [120, 62, 130]),
      ...feet(['Week 1', 'Week 6', 'Week 12'], 162),
    ],
  };
})();

/** The three averages over a faint price, and the day the 50 crosses the 200. */
export const MOVING_AVERAGES_PICTURE: Sketch = {
  size: [256, 166],
  parts: [
    ...[15.2, 53, 90.9].map((height) => level(height, WHOLE)),
    { line: along(YEAR_PRICE, WHOLE), ink: 'quiet' },
    { line: along(YEAR_200, WHOLE), ink: 'three', thick: 2 },
    { line: along(YEAR_50, WHOLE), ink: 'two', thick: 2 },
    { line: along(YEAR_20, WHOLE), ink: 'one', thick: 2 },
    { dot: [across(WHOLE, 58.4), down(WHOLE, 63.5)], ink: 'ink' },
    ...tag('The 50 crosses the 200', [104, 120, 146]),
    ...feet(['Feb', 'Jul', 'Dec'], 162),
  ],
  keys: [
    { name: '20-day', slot: 0 },
    { name: '50-day', slot: 1 },
    { name: '200-day', slot: 2 },
    { name: 'Price', slot: 'other' },
  ],
};

/** The price above and its RSI below: under 30 for weeks while the price keeps falling. */
export const OVERSOLD_PICTURE: Sketch = ((): Sketch => {
  const [price, rsi] = [beside(UPPER), beside(LOWER)];
  return {
    size: [256, 208],
    parts: [
      ...[16, 56, 96].map((height) => level(height, price)),
      { line: along(FALL_PRICE, price), ink: 'negative', thick: 2 },
      { dot: [across(price, 28.6), down(price, FALL_PRICE[20]!)], ink: 'ink' },
      { dot: [250, down(price, FALL_PRICE[70]!)], ink: 'negative' },
      ...tag('RSI goes under 30 at $81', [94, 0, 156]),
      { box: [24, down(rsi, 70), 226, 24], fill: 'negative', faint: 0.14 },
      level(30, rsi, '4 3'),
      level(70, rsi, '4 3'),
      { line: along(FALL_RSI, rsi), ink: 'one', thick: 2 },
      { says: '70', at: [0, down(rsi, 30) + 4], look: 'quiet' },
      { says: '30', at: [0, down(rsi, 70) + 4], look: 'quiet' },
      ...feet(['Sep', 'Oct', 'Dec'], 206),
    ],
  };
})();

/** Two averages with the gap between them shaded, then that gap drawn alone against nought. */
export const MACD_PICTURE: Sketch = ((): Sketch => {
  const [fast, slow, gap] = [along(FAST, UPPER), along(SLOW, UPPER), along(MACD, LOWER)];
  const nought = down(LOWER, 50);
  return {
    size: [256, 208],
    parts: [
      { shape: `${fast} ${backwards(slow)}`, fill: 'one', faint: 0.18 },
      { line: slow, ink: 'two', thick: 2 },
      { line: fast, ink: 'one', thick: 2 },
      { says: 'Two averages of the price', at: [0, 16], look: 'quiet' },
      { shape: `0,${nought} ${gap} 250,${nought}`, fill: 'one', faint: 0.18 },
      level(50, LOWER),
      { line: gap, ink: 'ink', thick: 2 },
      { says: 'MACD: the gap, on its own', at: [0, 120], look: 'quiet' },
      ...feet(['Sep', 'Oct', 'Dec'], 206),
    ],
    keys: [
      { name: 'Fast, 12 days', slot: 0 },
      { name: 'Slow, 26 days', slot: 1 },
      { name: 'MACD', slot: 'own' },
    ],
  };
})();

/** The price up to today, and the part after it left blank. */
export const NOT_KNOWN_PICTURE: Sketch = {
  size: [256, 166],
  parts: [
    ...[13.6, 47.7, 81.8].map((height) => level(height, WHOLE)),
    { box: [155, 4, 95, 140], fill: 'well' },
    { line: '155,4 155,144', ink: 'quiet', dash: '4 3' },
    { line: along(SO_FAR, WHOLE, 62), ink: 'ink', thick: 2 },
    { dot: [155, down(WHOLE, SO_FAR[70]!)], ink: 'ink' },
    ...tag('Indicators use this part', [0, 4, 150]),
    ...tag('Not known', [164, 77, 77]),
    ...feet(['Sep', 'Today', 'Next'], 162, 155),
  ],
};

/** A price in its band (`BandChart`): narrow in the quiet weeks and wide in the jumpy ones. */
export const BOLLINGER_CHART = {
  points: BAND_PRICE,
  band: BAND_MIDDLE.map((price, day) => ({ low: price - BAND_HALF[day]!, high: price + BAND_HALF[day]! })),
  middle: BAND_MIDDLE,
};

/* The checks' own pictures (learn-lessons-new-charts-b-v3.html): other made-up shares than the lessons' above. */

/** A small chart to tap, and one chart with places to tap. */
const SMALL: Panel = [2, 4, 96, 52];
const TAPPED: Panel = [0, 4, 250, 104];
const small = (parts: SketchPart[]): Sketch => ({ size: [100, 60], parts });
const tapped = (parts: SketchPart[], days: [string, string, string], at?: number): Sketch => ({ size: [256, 130], parts: [...parts, ...feet(days, 126, at)] });
/** Where a place sits on the whole sheet, in hundredths, from hundredths of the panel. */
export const place = (x: number, y: number): [x: number, y: number] => [round((across(TAPPED, x) / 256) * 100), round((down(TAPPED, y) / 130) * 100)];

const SPEEDING_UP = [86.7, 83.3, 80, 73.3, 63.3, 50, 33.3, 13.3];
const SLOWING = [86.7, 66.7, 50, 36.7, 26.7, 20, 16.7, 15];
const FALLING = [20, 30, 43.3, 53.3, 66.7, 76.7, 83.3, 86.7];
const oneLine = (heights: number[]) => small([{ line: along(heights, SMALL), ink: 'ink', thick: 2 }]);
export const MOMENTUM_CHECK = { faster: oneLine(SPEEDING_UP), slower: oneLine(SLOWING), falling: oneLine(FALLING) };

/** The reply to a wrong tap: the same picture with the mistake said on it, at a clear spot. */
const saying = (sheet: Sketch, says: string, at: [x: number, y: number], lean?: 'middle' | 'end'): Sketch => ({ ...sheet, parts: [...sheet.parts, { says, at, lean }] });
const oneLineLarge = (heights: number[]) => tapped([{ line: along(heights, TAPPED), ink: 'ink', thick: 2 }], ['Week 1', 'Week 6', 'Week 12']);
export const MOMENTUM_MISTAKES = {
  faster: saying(oneLineLarge(SPEEDING_UP), 'Getting steeper', [120, 40], 'end'),
  falling: saying(oneLineLarge(FALLING), 'Going down', [150, 40]),
};

const twoAverages = (long: readonly number[], short: readonly number[], large = false): Sketch => ({
  ...(large ? (parts: SketchPart[]) => tapped(parts, ['Month 1', 'Month 6', 'Month 12']) : small)([
    { line: along(long, large ? TAPPED : SMALL), ink: 'three', thick: 2 },
    { line: along(short, large ? TAPPED : SMALL), ink: 'two', thick: 2 },
  ]),
  keys: [
    { name: '50-day', slot: 1 },
    { name: '200-day', slot: 2 },
  ],
});
/** The 200-day, then the 50-day. */
const STAYS_UNDER = [[50, 52.1, 54.2, 54.2, 54.2, 52.1, 50, 47.9], [83.3, 87.5, 83.3, 79.2, 75, 70.8, 68.8, 66.7]] as const;
const CROSSES_BELOW = [[50, 47.9, 45.8, 45.8, 47.9, 50, 54.2, 58.3], [16.7, 25, 37.5, 50, 62.5, 70.8, 75, 79.2]] as const;
export const AVERAGES_CHECK = {
  under: twoAverages(...STAYS_UNDER),
  below: twoAverages(...CROSSES_BELOW),
  above: twoAverages([50, 54.2, 58.3, 58.3, 56.2, 52.1, 45.8, 39.6], [75, 79.2, 75, 66.7, 54.2, 41.7, 29.2, 16.7]),
};

export const AVERAGES_MISTAKES = {
  under: saying(twoAverages(...STAYS_UNDER, true), 'Closer, but still under', [250, 40], 'end'),
  below: saying(twoAverages(...CROSSES_BELOW, true), 'The 50 crosses below', [250, 40], 'end'),
};

/** Every second day: the band's upper and lower edges, and the price inside it. */
const EDGE_OVER = [53.6, 51.6, 49.8, 48.9, 47.5, 46.8, 46.5, 46.5, 47.1, 47.3, 46.7, 45.8, 45, 44.5, 44, 43.6, 43.5, 43.6, 43.9, 44.2, 42.3, 39.4, 36, 34, 33, 31.7, 30.9, 29.8, 26.1, 26.3, 24.5, 23.8, 23.7, 24.2, 21.1, 19.3, 21.1, 24.3, 31.1, 32.4, 35.4, 37.5, 39.4, 45.8, 46.2, 45.8, 47.2, 46.9, 40.2, 33.3, 30.9, 30.6, 30.7, 30.6, 31.4, 35.4, 36.4, 36.4, 36.9, 41.2, 40.6];
const EDGE_UNDER = [59.6, 60.5, 60.8, 60.1, 59.7, 58.9, 58.1, 56.9, 54.9, 53.7, 52.8, 52.8, 52.7, 52.3, 52.2, 51.8, 51.1, 49.9, 48.8, 47.5, 48.4, 49.6, 50.9, 50.8, 50.2, 49.5, 47.9, 46.5, 46.1, 45, 47.8, 50.2, 52.7, 53.2, 60.5, 68.5, 71.5, 74, 76.6, 83.5, 84.2, 83.8, 83.2, 81.5, 85.9, 88.9, 89.1, 89.3, 90.3, 88.6, 87.6, 87.6, 87.6, 86.9, 78.8, 69.6, 64.8, 62.8, 65.1, 65, 67.4];
const IN_BAND = [53.5, 51.2, 48.9, 50.9, 47.2, 51.1, 50.7, 50.5, 49.7, 48.5, 46.5, 46, 46.5, 45.6, 45.9, 45.6, 47.7, 45.2, 44.9, 44.3, 40.2, 37.4, 35.8, 35.3, 37.6, 34.5, 36, 32.2, 23.4, 45, 40.5, 47.4, 45.2, 40, 68.6, 65.8, 58.8, 59.9, 75.7, 79.8, 62.9, 54.2, 55.1, 72, 86.5, 77.8, 61.7, 56.9, 44.5, 38.2, 48.1, 52.6, 53.3, 54.1, 47.6, 53.3, 46.1, 56.3, 55, 63, 68.2];
export const BAND_CHECK = tapped(
  [
    { shape: `${along(EDGE_OVER, TAPPED)} ${backwards(along(EDGE_UNDER, TAPPED))}`, fill: 'one', faint: 0.18 },
    { line: along(IN_BAND, TAPPED), ink: 'ink', thick: 2 },
  ],
  ['Jul', 'Sep', 'Dec'],
);
export const BAND_MISTAKES = {
  narrow: saying(BAND_CHECK, 'Narrow: quiet weeks', [0, 88]),
  wider: saying(BAND_CHECK, 'Wider than before', [135, 14], 'end'),
};

const CHECK_RSI = [28.4, 26.8, 25.2, 22.5, 18.1, 17.3, 18.9, 15, 17.4, 14.9, 14.3, 13.7, 12.7, 11, 10.5, 9.3, 8.5, 7.8, 7.2, 6.9, 6, 6.9, 6, 5.7, 5.3, 10.2, 9.6, 11.9, 20.1, 19.4, 19.1, 28.3, 29.5, 26.6, 30.5, 27.6, 30.7, 32.2, 37, 47.5, 45.7, 54.6, 56.7, 57.4, 60.8, 64.5, 62.6, 61.2, 68.9, 69.8, 65.6, 69.7, 71.6, 73.4, 72.7, 75.8, 77.4, 78.9, 78.1, 81.8, 81, 81.6, 84.3, 84.5, 85.3, 85.5, 86.8, 87.6, 88.8, 89.3, 87.8, 90, 90.7, 91.1, 91.8, 92.2, 92.5, 92.5];
export const RSI_CHECK = ((): Sketch => {
  const panel = beside(TAPPED);
  return tapped(
    [
      { box: [24, down(panel, 70), 226, round(down(panel, 100) - down(panel, 70))], fill: 'negative', faint: 0.14 },
      level(30, panel, '4 3'),
      level(70, panel, '4 3'),
      { line: along(CHECK_RSI, panel), ink: 'one', thick: 2 },
      { says: '70', at: [0, down(panel, 30) + 4], look: 'quiet' },
      { says: '30', at: [0, down(panel, 70) + 4], look: 'quiet' },
    ],
    ['Sep', 'Oct', 'Dec'],
  );
})();
export const RSI_MISTAKES = {
  over: saying(RSI_CHECK, 'Over 70: overbought', [122, 16]),
  between: saying(RSI_CHECK, 'Between 30 and 70', [118, 60], 'end'),
};
/** The same, for a panel that starts after the figures down its side. */
export const placeBeside = (x: number, y: number): [x: number, y: number] => place((across(beside(TAPPED), x) / 250) * 100, y);

/** Every second day. */
const CHECK_MACD = [50.1, 51, 52.2, 53.2, 54.4, 56, 57.6, 58.7, 60, 61, 62, 62.8, 63.4, 63.1, 60.9, 56.9, 52.5, 47.5, 43, 38.4, 34.4, 30.6, 27.5, 24.3, 21.7, 19.6, 17.6, 15.6, 13.7, 12.5, 11.5, 11.8, 13.4, 15.5, 17.5, 19.7, 22.6, 25.4, 27.5, 29.4, 31.2, 32.9, 34.3, 35.1, 36.1, 37, 38.3, 38.8, 39.2, 40, 40.2, 40.8, 41.6, 41.7];
export const MACD_CHECK = ((): Sketch => {
  const [gap, nought] = [along(CHECK_MACD, TAPPED), down(TAPPED, 50)];
  return tapped(
    [
      { shape: `0,${nought} ${gap} 250,${nought}`, fill: 'one', faint: 0.18 },
      level(50, TAPPED),
      { line: gap, ink: 'ink', thick: 2 },
      { says: 'Zero', at: [0, nought - 6], look: 'quiet' },
    ],
    ['Sep', 'Oct', 'Dec'],
  );
})();

export const MACD_MISTAKES = {
  below: saying(MACD_CHECK, 'Below zero', [55, 106], 'middle'),
  growing: saying(MACD_CHECK, 'Still growing', [78, 26], 'end'),
};

/** The lesson's own picture without its words, which would answer the question. */
export const NOT_KNOWN_CHECK = tapped(
  [
    ...[13.6, 47.7, 81.8].map((height) => level(height, TAPPED)),
    { box: [155, 4, 95, 104], fill: 'well' },
    { line: '155,4 155,108', ink: 'quiet', dash: '4 3' },
    { line: along(SO_FAR, TAPPED, 62), ink: 'ink', thick: 2 },
  ],
  ['Sep', 'Today', 'Next'],
  155,
);
export const NOT_KNOWN_MISTAKES = { next: saying(NOT_KNOWN_CHECK, 'Not known yet', [202, 96], 'middle') };
