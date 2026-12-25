import { monthWords } from '@/lib/goal-chart';

/** What the two goal pictures share: the line's shape, the dots, and the words under and beside the plot. */

export const LINE = { fill: 'none', strokeLinejoin: 'round', strokeLinecap: 'round', vectorEffect: 'non-scaling-stroke' } as const;
export const DOT = 'absolute h-[12px] w-[12px] -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-panel';
export const FOOT = 'absolute top-full mt-[6px] whitespace-nowrap text-small text-ink-3';
export const MARK = 'absolute left-full -translate-y-1/2 whitespace-nowrap pl-[10px] text-small tabular-nums text-ink-3';

export const pct = (value: number) => `${value.toFixed(1)}%`;
export const lineOf = (points: { at: number }[], y: (i: number) => number) => points.map((point, i) => `${i ? 'L' : 'M'}${(point.at * 100).toFixed(1)} ${y(i).toFixed(1)}`).join(' ');

export function Foot({ start, middle, endDay }: { start: string; middle: { at: number; text: string }; endDay: string }) {
  return (
    <>
      <span aria-hidden className={`${FOOT} left-0`}>{start}</span>
      <span aria-hidden className={`${FOOT} -translate-x-1/2`} style={{ left: pct(middle.at * 100) }}>{middle.text}</span>
      <span aria-hidden className={`${FOOT} left-full -translate-x-full`}>{monthWords(endDay)}</span>
    </>
  );
}
