import type { Mood, MoodPart, PartKey } from '@/lib/market-mood/mood';
import type { MoodPast, MoodRead } from '@/lib/market-mood/read';

/** Made-up readings in the shape the weekday job stores, for pictures and tests of every state. */
const DAY_MS = 86_400_000;
const LAST = '2026-12-23';
const part = (key: PartKey, score: number | null, more: Partial<MoodPart> = {}): MoodPart => ({ part: key, score, as_of: LAST, source: 'Yahoo Finance', why: score === null ? 'not_read' : null, ...more });

export const FIVE: Mood = {
  as_of: LAST, reading: 44,
  parts: [part('trend', 31.4), part('calm', 62.6), part('spread', 47.5), part('shares_or_bonds', 55.1), part('appetite', 23.2)],
};
/** Calm is missing, so the reading is the average of the other four. */
export const FOUR: Mood = { as_of: LAST, reading: 39, parts: FIVE.parts.map((one) => (one.part === 'calm' ? part('calm', null, { as_of: null }) : one)) };
/** Two parts are missing, one of them because its prices stopped a day early: no reading. */
export const THREE: Mood = {
  as_of: LAST, reading: null,
  parts: FOUR.parts.map((one) => (one.part === 'appetite' ? part('appetite', null, { as_of: '2026-12-22', why: 'behind' }) : one)),
};
export const DAY_BEFORE: Mood = { ...FIVE, as_of: '2026-12-22', reading: 47, parts: FIVE.parts.map((one) => ({ ...one, as_of: '2026-12-22' })) };
/** The longest words the scale has, at its top. */
const HIGHEST: Mood = { ...FIVE, reading: 100, parts: FIVE.parts.map((one) => ({ ...one, score: 100 })) };
const LOWEST: Mood = { ...FIVE, reading: 0, parts: FIVE.parts.map((one) => ({ ...one, score: 0 })) };

/** `count` weekdays up to the last one, with a made-up mood and a made-up index on each. */
export function madeUpPast(count: number): MoodPast {
  const days: string[] = [];
  for (let at = Date.parse(LAST); days.length < count; at -= DAY_MS) if (![0, 6].includes(new Date(at).getUTCDay())) days.unshift(new Date(at).toISOString().slice(0, 10));
  return {
    days,
    readings: days.map((_, at) => (at === days.length - 1 ? 44 : Math.round(52 + 26 * Math.sin(at / 17) + 9 * Math.sin(at / 4)))),
    index: days.map((_, at) => 6000 + at * 2.4 + 190 * Math.sin(at / 17)),
  };
}

const ok = (latest: Mood, before: Mood | null = DAY_BEFORE): MoodRead => ({ status: 'ok', latest, before });
const YEAR = madeUpPast(262);
/** What the page is given in each state it has. */
export const PAGE_STATES: Record<string, { read: MoodRead; past: MoodPast | null; last?: boolean }> = {
  reading: { read: ok(FIVE), past: YEAR },
  'first-days': { read: ok(FIVE), past: madeUpPast(4) },
  'first-weeks': { read: ok(FIVE), past: { ...madeUpPast(40), index: null } },
  'four-parts': { read: ok(FOUR), past: YEAR },
  'no-reading': { read: ok(THREE), past: YEAR },
  'last-reading': { read: ok(THREE), past: YEAR, last: true },
  highest: { read: ok(HIGHEST), past: YEAR },
  lowest: { read: ok(LOWEST), past: null },
  failed: { read: { status: 'failed' }, past: null },
  empty: { read: { status: 'empty' }, past: null },
  none: { read: { status: 'none' }, past: null },
};
/** What Home's row is given in each state it has. Undefined is the wait. */
export const ROW_STATES: Array<[string, MoodRead | undefined]> = [
  ['drawn', ok(FIVE)], ['waiting', undefined], ['highest', ok(HIGHEST)], ['lowest', ok(LOWEST)], ['no-reading', ok(THREE)], ['failed', { status: 'failed' }], ['empty', { status: 'empty' }],
];
