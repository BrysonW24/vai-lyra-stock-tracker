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
  const themes = stored.themes.flatMap((one): TurningTheme[] => {
    if (!isRow(one) || typeof one.theme !== 'string' || !(one.theme in THEME_WORDS)) return [];
    const isPoint = (point: unknown): point is ThemePoint => isRow(point) && isDay(point.on) && isNumber(point.ahead) && isNumber(point.week);
    // A theme whose figures cannot be read is kept with none, so the card names it as not drawn.
    const points = Array.isArray(one.points) && one.points.every(isPoint) ? one.points : [];
    return [{ theme: one.theme, companies: isNumber(one.companies) ? one.companies : 0, counted: isNumber(one.counted) ? one.counted : 0, points }];
  });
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

/** "1 theme", "10 themes". */
export const themeCount = (count: number) => `${count} ${count === 1 ? 'theme' : 'themes'}`;
const list = (names: string[]) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);
/** The most names a group gives in the answer. */
const NAMED = 2;
/** Points gained in the week before a theme is said to gain: less is a week much like the index's own. */
const GAINED = 0.5;
/** How far a dot keeps from the box's edge, in percent: more at the top and foot, where the corner words are. */
const EDGE = { across: 6, up: 16 };

/** Every theme placed on one scale, and the answer in words. */
export function turningPicture({ themes }: Turning): { placed: PlacedTheme[]; answer: string[]; missing: string[]; label: string } {
  const drawn = themes.filter(({ points }) => points.length > 0);
  const now = ({ points }: TurningTheme) => points.at(-1)!;
  const gaining = drawn.filter((theme) => now(theme).week >= GAINED).sort((a, b) => now(b).week - now(a).week);
  const turning = gaining.filter((theme) => now(theme).ahead < 0);
  const leading = gaining.filter((theme) => now(theme).ahead >= 0);
  const named = new Set([...turning.slice(0, NAMED), ...leading.slice(0, NAMED)].map(({ theme }) => theme));
  const words = (group: TurningTheme[]) =>
    list([...group.slice(0, NAMED).map(({ theme }) => THEME_WORDS[theme]!), ...(group.length > NAMED ? [`${group.length - NAMED} more`] : [])]);
  const answer = [
    ...(turning.length ? [`Behind but turning up: ${words(turning)}.`] : []),
    ...(leading.length ? [`Ahead and still gaining: ${words(leading)}.`] : []),
  ];
  if (answer.length === 0) answer.push('No theme clearly gained on the index this week.');

  const points = drawn.flatMap((theme) => theme.points);
  // One scale each way, the same distance either side of the index, so the middle lines are always "level with it".
  const across = Math.max(1, ...points.map(({ ahead }) => Math.abs(ahead)));
  const up = Math.max(1, ...points.map(({ week }) => Math.abs(week)));
  const place = (value: number, most: number, edge: number) => 50 + (value / most) * (50 - edge);
  const signed = (value: number) => {
    const size = Math.abs(value).toFixed(1);
    return size === '0.0' ? 'level' : `${value < 0 ? '-' : '+'}${size}`;
  };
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
    label: `${themeCount(drawn.length)} against the S&P 500, in points over 30 days and then this week: ${drawn.map((theme) => `${THEME_WORDS[theme.theme]} ${signed(now(theme).ahead)}, ${signed(now(theme).week)}`).join('; ')}.`,
  };
}

/** Where a theme's name sits by its dot: beside it, or centred over or under it. `down` is how far below the dot's middle the name's middle is, in pixels. */
export type NameSpot = { side: 'right' | 'left' | 'middle'; down: number };
type Box = { left: number; right: number; top: number; foot: number };

/** The chart's inside width from a 320 phone (254) to a laptop. A spot has to be clear on all of them. */
const WIDTHS = [254, 280, 309, 360, 420, 480, 600, 760, 1000];
const TRIES: NameSpot[] = [
  { side: 'right', down: 0 }, { side: 'left', down: 0 }, { side: 'middle', down: -15 }, { side: 'middle', down: 15 },
  { side: 'right', down: -10 }, { side: 'right', down: 10 }, { side: 'left', down: -10 }, { side: 'left', down: 10 },
];
const meets = (a: Box, b: Box) => a.left < b.right && b.left < a.right && a.top < b.foot && b.top < a.foot;
/** A name's room in 12px semibold, a little generous so a wider font still fits. */
const roomFor = (name: string) => name.length * 7.2 + 2;

/** The four corner words, 12px, 8px in and 4px from the top or foot. */
const corners = (width: number, height: number): Box[] => [
  { left: 8, right: 114, top: 4, foot: 22 }, { left: width - 96, right: width - 8, top: 4, foot: 22 },
  { left: 8, right: 94, top: height - 22, foot: height - 4 }, { left: width - 98, right: width - 8, top: height - 22, foot: height - 4 },
];

/**
 * A spot for each named theme, chosen together: touching its own dot, clear of the other names, the other dots, the
 * corner words and the edges. As many names as fit, over as few tails as they can. Null when no spot is clear: the name
 * is then left off the chart, never moved away from its dot, because the answer above the chart already says it.
 */
export function nameSpots(placed: PlacedTheme[], height: number): Map<string, NameSpot | null> {
  const around = (x: number, y: number, by: number): Box => ({ left: x - by, right: x + by, top: y - by, foot: y + by });
  const named = placed.filter((theme) => theme.named);
  // Every spot that is clear of all but the other names, with its box at each width and how many steps of tail it covers.
  const choices = named.map((theme) => TRIES.flatMap((spot) => {
    let over = 0;
    const boxes: Box[] = [];
    for (const width of WIDTHS) {
      const now = theme.at.at(-1)!;
      const [dot, room, middle] = [(now.x / 100) * width, roomFor(theme.name), (now.y / 100) * height + spot.down];
      const left = spot.side === 'right' ? dot + 8 : spot.side === 'left' ? dot - 8 - room : dot - room / 2;
      const box = { left, right: left + room, top: middle - 8, foot: middle + 8 };
      if (box.left < 3 || box.right > width - 3 || box.top < 0 || box.foot > height) return [];
      const others = placed.filter((other) => other !== theme).map(({ at }) => around((at.at(-1)!.x / 100) * width, (at.at(-1)!.y / 100) * height, 5));
      if ([...corners(width, height), ...others].some((one) => meets(box, one))) return [];
      for (const { at } of placed) {
        at.slice(1).forEach((to, i) => {
          const from = at[i]!;
          for (let step = 0; step <= 8; step += 1) {
            const x = ((from.x + ((to.x - from.x) * step) / 8) / 100) * width;
            const y = ((from.y + ((to.y - from.y) * step) / 8) / 100) * height;
            if (meets(box, around(x, y, 0.1))) over += 1;
          }
        });
      }
      boxes.push(box);
    }
    return [{ spot, boxes, over }];
  }));
  type Choice = (typeof choices)[number][number] | null;
  let best: { picked: Choice[]; off: number; over: number } = { picked: named.map(() => null), off: Infinity, over: 0 };
  const choose = (picked: Choice[], off: number, over: number) => {
    if (off > best.off || (off === best.off && over >= best.over)) return;
    if (picked.length === named.length) {
      best = { picked, off, over };
      return;
    }
    for (const choice of choices[picked.length]!) {
      if (!picked.some((had) => had?.boxes.some((box, i) => meets(box, choice.boxes[i]!)))) choose([...picked, choice], off, over + choice.over);
    }
    choose([...picked, null], off + 1, over);
  };
  choose([], 0, 0);
  return new Map(named.map(({ theme }, i) => [theme, best.picked[i]?.spot ?? null]));
}

export const closesTo = (day: string) => `daily closes to ${dayLabel(day)}`;
