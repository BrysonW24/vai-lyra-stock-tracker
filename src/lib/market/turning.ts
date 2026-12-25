import { dayLabel } from '@/lib/local-day';

/**
 * The words and places of two market charts (chart-options-4-5-6, options 4 and 5). Their figures are worked out each
 * weekday evening by workers/indicators/turning.py; nothing is recalculated here. Pure.
 */

/** One close: how many scanned names were above their own 50-day average, of the ones that had an average. */
export type HeldDay = [day: string, above: number, of: number];
export interface HoldingUp {
  /** Names on the scan list, with or without an average. */
  names: number;
  /** Oldest first: every session of the last month, and one a week before it. */
  days: HeldDay[];
}

export interface ThemePoint {
  on: string;
  /** Percentage points ahead of the S&P 500 over about a month; below nought is behind it. */
  ahead: number;
  /** Points gained on it over the last five sessions. */
  week: number;
}
export interface TurningTheme {
  theme: string;
  companies: number;
  counted: number;
  /** Oldest first, a week apart; the last is the newest close. None when too few companies had a price. */
  points: ThemePoint[];
}
export interface Turning {
  asOf: string;
  themes: TurningTheme[];
}

type Row = Record<string, unknown>;
const isRow = (value: unknown): value is Row => typeof value === 'object' && value !== null && !Array.isArray(value);
const isDay = (value: unknown): value is string => typeof value === 'string' && /^\d{4}-\d\d-\d\d$/.test(value);
const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

/** The stored figures, or null when they are not there or not in the shape the job writes. */
export function holdingUpOf(stored: unknown): HoldingUp | null {
  if (!isRow(stored) || !isNumber(stored.names) || !Array.isArray(stored.days)) return null;
  const days = stored.days.filter((one): one is HeldDay => Array.isArray(one) && isDay(one[0]) && isNumber(one[1]) && isNumber(one[2]) && one[2] > 0 && one[1] >= 0 && one[1] <= one[2]);
  return days.length > 1 && days.length === stored.days.length ? { names: stored.names, days } : null;
}

export function turningOf(stored: unknown): Turning | null {
  if (!isRow(stored) || !isDay(stored.as_of) || !Array.isArray(stored.themes)) return null;
  const themes = stored.themes.filter((one): one is TurningTheme =>
    isRow(one) && typeof one.theme === 'string' && one.theme in THEME_WORDS && isNumber(one.companies) && isNumber(one.counted) && Array.isArray(one.points) &&
    one.points.every((point) => isRow(point) && isDay(point.on) && isNumber(point.ahead) && isNumber(point.week)));
  return themes.some(({ points }) => points.length > 0) ? { asOf: stored.as_of, themes } : null;
}

// --- How many are holding up ---------------------------------------------------------------------------

const DAY_MS = 86_400_000;
const at = (day: string) => Date.parse(`${day}T12:00:00Z`);
export const share = ([, above, of]: HeldDay) => (100 * above) / of;
/** Shares closer than this are "about as many": one or two names crossing is not a change. */
const SAME = 3;

/** The close three weeks before the newest, or the last one before it within a few days. */
export function threeWeeksBefore(days: HeldDay[]): HeldDay | null {
  const target = at(days.at(-1)![0]) - 21 * DAY_MS;
  return days.filter(([day]) => at(day) <= target && at(day) > target - 6 * DAY_MS).at(-1) ?? null;
}

export function holdingWords(days: HeldDay[]): string {
  const now = days.at(-1)!;
  const before = threeWeeksBefore(days);
  const twice = now[1] * 2;
  const half = twice === now[2] ? 'exactly half' : twice > now[2] ? 'more than half' : 'less than half';
  if (!before) return `${half.charAt(0).toUpperCase()}${half.slice(1)} are holding up.`;
  const change = share(now) - share(before);
  if (Math.abs(change) < SAME) return `About as many are holding up as three weeks ago, ${half}.`;
  // "But still" only where the two halves of the sentence pull apart.
  const apart = change < 0 ? twice > now[2] : twice < now[2];
  return `${change < 0 ? 'Fewer' : 'More'} are holding up than three weeks ago, ${apart ? 'but still' : 'and'} ${half}.`;
}

export type Span = '1M' | '6M' | '1Y';
const SPAN_DAYS: Record<Span, number> = { '1M': 31, '6M': 183, '1Y': 366 };

/** The closes in a span, each at its own place in time: the older ones are a week apart and the newer a day. */
export function held(days: HeldDay[], span: Span): Array<{ day: string; x: number; share: number }> {
  const end = at(days.at(-1)![0]);
  const shown = days.filter(([day]) => at(day) >= end - SPAN_DAYS[span] * DAY_MS);
  const start = at(shown[0]![0]);
  return shown.map((one) => ({ day: one[0], x: end === start ? 100 : ((at(one[0]) - start) / (end - start)) * 100, share: share(one) }));
}

// --- Ahead or behind, and turning ----------------------------------------------------------------------

/** Each theme in a word or two, short enough to sit beside its dot on a 320 phone. */
export const THEME_WORDS: Record<string, string> = {
  'agi-infrastructure': 'AI', 'space-economy': 'Space', 'power-grid': 'Power Grid', 'nuclear-uranium': 'Nuclear', semiconductors: 'Chips', 'critical-minerals': 'Minerals',
  'defence-drones': 'Defence', 'robotics-automation': 'Robotics', cybersecurity: 'Cyber', 'quantum-computing': 'Quantum', 'fusion-energy': 'Fusion',
};

export interface PlacedTheme {
  theme: string;
  name: string;
  /** Oldest first, in percent of the box from its top left; the last is now. */
  at: Array<{ x: number; y: number }>;
  now: ThemePoint;
  /** Named on the chart, and in the answer. */
  named: boolean;
}

const list = (names: string[]) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);
/** The most names a group gives in the answer. */
const NAMED = 2;
/** How far a dot keeps from the box's edge, in percent: more at the top and foot, where the corner words are. */
const EDGE = { across: 6, up: 16 };

/** Every theme placed on one scale, and the answer in words. */
export function turningPicture({ themes }: Turning): { placed: PlacedTheme[]; answer: string[]; missing: string[]; label: string } {
  const drawn = themes.filter(({ points }) => points.length > 0);
  const now = ({ points }: TurningTheme) => points.at(-1)!;
  const gaining = drawn.filter((theme) => now(theme).week > 0).sort((a, b) => now(b).week - now(a).week);
  const turning = gaining.filter((theme) => now(theme).ahead < 0);
  const leading = gaining.filter((theme) => now(theme).ahead >= 0);
  const named = new Set([...turning.slice(0, NAMED), ...leading.slice(0, NAMED)].map(({ theme }) => theme));
  const words = (group: TurningTheme[]) =>
    list([...group.slice(0, NAMED).map(({ theme }) => THEME_WORDS[theme]!), ...(group.length > NAMED ? [`${group.length - NAMED} more`] : [])]);
  const answer = [
    ...(turning.length ? [`Behind but turning up: ${words(turning)}.`] : []),
    ...(leading.length ? [`Ahead and still gaining: ${words(leading)}.`] : []),
  ];
  if (answer.length === 0) answer.push('No theme gained on the index this week.');

  const points = drawn.flatMap((theme) => theme.points);
  // One scale each way, the same distance either side of the index, so the middle lines are always "level with it".
  const across = Math.max(1, ...points.map(({ ahead }) => Math.abs(ahead)));
  const up = Math.max(1, ...points.map(({ week }) => Math.abs(week)));
  const place = (value: number, most: number, edge: number) => 50 + (value / most) * (50 - edge);
  const signed = (value: number) => `${value < 0 ? '-' : '+'}${Math.abs(value).toFixed(1)}`;
  return {
    placed: drawn.map((theme) => ({
      theme: theme.theme,
      name: THEME_WORDS[theme.theme]!,
      at: theme.points.map(({ ahead, week }) => ({ x: place(ahead, across, EDGE.across), y: 100 - place(week, up, EDGE.up) })),
      now: now(theme),
      named: named.has(theme.theme),
    })),
    answer,
    missing: themes.filter(({ points: own }) => own.length === 0).map(({ theme }) => THEME_WORDS[theme]!),
    label: `${drawn.length} themes against the S&P 500, in points over 30 days and then this week: ${drawn.map((theme) => `${THEME_WORDS[theme.theme]} ${signed(now(theme).ahead)}, ${signed(now(theme).week)}`).join('; ')}.`,
  };
}

/** How far apart two names sit, in pixels, and where each goes when their dots are closer than that. */
const LINE = 16;
/** The corner words' own height at the foot, kept clear. */
const FOOT = 20;
export function nameTops(ys: number[], height: number): number[] {
  const order = ys.map((_, i) => i).sort((a, b) => ys[a]! - ys[b]!);
  const tops = [...ys];
  order.forEach((i, n) => {
    if (n > 0) tops[i] = Math.max(tops[i]!, tops[order[n - 1]!]! + LINE);
  });
  // Pushed past the foot, they move back up together.
  for (let n = order.length - 1, most = height - FOOT - LINE / 2; n >= 0; n -= 1, most -= LINE) tops[order[n]!] = Math.min(tops[order[n]!]!, most);
  return tops;
}

export const closesTo = (day: string) => `daily closes to ${dayLabel(day)}`;
