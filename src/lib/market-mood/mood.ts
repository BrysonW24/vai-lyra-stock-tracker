/**
 * Market mood, 0 to 100, for US shares: the shape workers/indicators/mood.py stores in each weekday's summary, and the
 * words the screens say about it. The app never works a score out. It says what was stored, and what is missing.
 */
import { z } from 'zod';

export const PART_KEYS = ['trend', 'calm', 'spread', 'shares_or_bonds', 'appetite'] as const;
export type PartKey = (typeof PART_KEYS)[number];

const score = z.number().min(0).max(100).nullable();
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const partSchema = z.object({
  part: z.enum(PART_KEYS),
  score,
  as_of: day.nullable(),
  source: z.string().min(1),
  /** Why there is no score: nothing came back, no close for the day, or too few past days to compare with. */
  why: z.enum(['not_read', 'behind', 'too_short']).nullable(),
});
export const moodSchema = z.object({
  as_of: day,
  reading: score,
  parts: z.array(partSchema).length(PART_KEYS.length).refine((parts) => new Set(parts.map((one) => one.part)).size === PART_KEYS.length),
});
export type Mood = z.infer<typeof moodSchema>;
export type MoodPart = Mood['parts'][number];

/** Fewer scored parts than this gives no reading (MIN_PARTS in mood.py). */
export const PARTS_NEEDED = 4;

/** Each part: its short name under a ring, its whole name, what it asks and what it is worked out from. */
export const PART_WORDS: Record<PartKey, { short: string; name: string; asks: string; from: string }> = {
  trend: { short: 'Trend', name: 'Trend', asks: 'Is the market above its usual level?', from: 'SPY, a fund of the S&P 500, against its own 125-day average.' },
  calm: { short: 'Calm', name: 'Calm', asks: 'How jumpy are prices?', from: "How little SPY's daily moves varied over 20 days, so a calmer market scores higher." },
  spread: { short: 'Spread', name: 'Spread', asks: 'Are most sectors joining in?', from: 'The share of US sector funds above their own 50-day average.' },
  shares_or_bonds: { short: 'Shares', name: 'Shares or bonds', asks: 'Which are people choosing?', from: "SPY's 20-day change, less that of IEF, a fund of US government bonds." },
  appetite: { short: 'Risk', name: 'Appetite for risk', asks: 'Are risky company bonds wanted?', from: "The 20-day change of HYG, a fund of risky company bonds, less IEF's." },
};

/** Five even steps from low to high. The words are Lyra's own. */
export const BANDS = ['Very nervous', 'Nervous', 'Even', 'Confident', 'Very confident'] as const;
export const bandOf = (reading: number): number => Math.min(BANDS.length - 1, Math.floor(reading / 20));
export const moodWord = (reading: number): string => BANDS[bandOf(reading)]!;

export const scored = (mood: Mood) => mood.parts.filter((one) => one.score !== null);
export const missing = (mood: Mood) => mood.parts.filter((one) => one.score === null);

/** Where the parts' closes came from, each source once, for the line under the reading. */
export const sourcesOf = (mood: Mood): string => [...new Set(mood.parts.map((one) => one.source))].join(' and ');

/** Why one part has no score, in a sentence. The day it stopped at is said when it is known. */
export function whyMissing(part: MoodPart, label: (day: string) => string): string {
  const { name } = PART_WORDS[part.part];
  if (part.why === 'behind') return part.as_of ? `${name} has prices only to ${label(part.as_of)}, so it is left out of the average.` : `${name} has no price for this close, so it is left out of the average.`;
  if (part.why === 'too_short') return `${name} has too few past days to compare with, so it is left out of the average.`;
  return `${name} could not be read for this close, so it is left out of the average.`;
}
