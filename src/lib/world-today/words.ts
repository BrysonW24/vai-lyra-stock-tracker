/** How a stored market fact reads on "The world today". Safe in the browser: no registry and no database here. */
import type { PastRecord, StoredChange } from './read';

export type Frame = 'd' | 'w' | 'm';
export const FRAMES: { value: Frame; label: string }[] = [
  { value: 'd', label: 'Day' },
  { value: 'w', label: 'Week' },
  { value: 'm', label: 'Month' },
];
export const TREND_WORDS = { up: 'rising', flat: 'flat', down: 'falling' } as const;

const FRAME_OF: Record<string, string> = { daily: 'Day', weekly: 'Week', monthly: 'Month' };

export type ChangeKind = { group: 'trend'; of: string } | { group: 'average'; of: string } | { group: 'yearly' } | { group: 'momentum' } | null;

/** Which card a change belongs in. An event added to the job later is null here, and is left off rather than mislabelled. */
export function kindOf(event: string): ChangeKind {
  const trend = /^(daily|weekly|monthly)_trend_(up|down)$/.exec(event);
  if (trend) return { group: 'trend', of: FRAME_OF[trend[1]!]! };
  const average = /^crossed_(above|below)_(\d+)d$/.exec(event);
  if (average) return { group: 'average', of: `${average[2]} day` };
  if (/^new_52w_(high|low)$/.test(event)) return { group: 'yearly' };
  return /^momentum_turning_(up|down)$/.test(event) ? { group: 'momentum' } : null;
}

/** "Month trend turned up", "Crossed above its 200 day average". Null for an event with no words yet. */
export function changeWords({ event, dir }: Pick<StoredChange, 'event' | 'dir'>): string | null {
  const kind = kindOf(event);
  if (!kind) return null;
  if (kind.group === 'trend') return `${kind.of} trend turned ${dir}`;
  if (kind.group === 'average') return `Crossed ${dir === 'up' ? 'above' : 'below'} its ${kind.of} average`;
  if (kind.group === 'yearly') return dir === 'up' ? 'New yearly high' : 'New yearly low';
  return `Momentum began turning ${dir}`;
}

/** What a past record says, and never more: under 30 cases it says nothing. */
export function recordWords({ n, rate, usual, verdict }: PastRecord): string {
  if (verdict === 'too_few_cases' || n === 0 || rate === null) return 'Too few to say';
  if (verdict === 'better_than_usual') return 'More often than usual';
  if (verdict === 'worse_than_usual') return 'Less often than usual';
  return rate === usual ? 'Same as usual' : 'No better than usual';
}

const figure = (value: number, least: number, most: number) => value.toLocaleString('en-AU', { minimumFractionDigits: least, maximumFractionDigits: most });
const COUNTS = new Set(['US hilo', 'ASX sectors above200']);

type Shown = { kind: string; source?: string; series: string; unit: string; members?: string | string[] };

/** What the big figure is, over it. */
export function levelLabel({ kind, source, unit }: Shown): string {
  if (kind === 'yield') return 'Yield';
  if (kind === 'rate') return 'Rate';
  if (kind === 'curve' || kind === 'spread') return 'Gap between the two yields';
  // A central bank sets its currency rates once a day: that is not a market's close.
  if (kind === 'fx' && (source === 'rba' || source === 'ecb_fx')) return 'Reference rate';
  if (kind === 'index' && unit === 'points') return 'Level';
  if (kind === 'ratio') return 'Ratio';
  return kind === 'breadth' ? 'Count' : 'Close';
}

export function levelWords(close: number, chart: Shown): string {
  if (chart.series === 'ASX sectors above200') return `${figure(close, 0, 0)} of ${Array.isArray(chart.members) ? chart.members.length : 11}`;
  if (chart.series === 'US hilo') return figure(close, 0, 0);
  if (chart.kind === 'breadth') return `${figure(close, 0, 1)}%`;
  if (chart.kind === 'index' && chart.unit === 'points') return figure(close, 2, 2);
  if (chart.kind === 'curve' || chart.kind === 'spread') return `${figure(close, 2, 2)} points`;
  if (chart.unit === 'points') return `${figure(close, 2, 3)}%`;
  if (chart.kind === 'fx') return figure(close, 2, 4);
  return figure(close, 2, Math.abs(close) < 10 ? 3 : 2);
}

/** "+3.5%", or "Up 0.05 points" for a yield: a move in points is not a gain, so it takes no sign and no colour. */
export function moveWords(change: number, chart: Shown): string {
  const tenth = Math.round(change * 10) / 10;
  if (chart.unit === 'percent') return tenth === 0 ? '0.0%' : `${tenth > 0 ? '+' : ''}${figure(tenth, 1, 1)}%`;
  if (change === 0) return 'No change';
  return `${change > 0 ? 'Up' : 'Down'} ${gapWords(change, chart)}${COUNTS.has(chart.series) ? '' : ' points'}`;
}

const gapWords = (gap: number, chart: Shown) => (chart.unit === 'percent' ? `${figure(Math.abs(gap), 1, 1)}%` : figure(Math.abs(gap), COUNTS.has(chart.series) ? 0 : 2, COUNTS.has(chart.series) ? 1 : 2));

export const averageWords = (gap: number, side: 'above' | 'below', chart: Shown) => `${gapWords(gap, chart)} ${side}`;
/** The gap under the yearly high is nought or less, as stored. */
export const highWords = (gap: number, chart: Shown) => (gap >= 0 ? 'At the high' : `${gapWords(gap, chart)} below`);

/** "A", "A and B", "A, B and C". */
export const listed = (names: string[]) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);

/** The notice over what changed: whether any turn has, by the strict rule, a past record of prices going on its way more often than they usually do. That is rare, and about one turn in forty would look special by luck. */
export function recordNotice({ charts, better, worse }: { charts: number; better: string[]; worse: string[] }): { headline: string; lines: string[] } | null {
  if (charts === 0) return null;
  const headline = better.length === 0 ? 'No turn here beats its usual record' : `${listed(better)} ${better.length === 1 ? 'beats its' : 'beat their'} usual record`;
  return {
    headline,
    lines: [
      ...(better.length
        ? ['After past turns like this, prices kept going more often than usual.', 'With this many turns read each day, one or two look special by luck.']
        : ['After past turns like these, prices did not clearly keep going more often than usual.']),
      ...(worse.length ? [`${listed(worse)} carried on less often than usual.`] : []),
    ],
  };
}
