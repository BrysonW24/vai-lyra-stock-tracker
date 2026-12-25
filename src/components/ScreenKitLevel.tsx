/**
 * One line around a middle that means level, as chart-relative-strength-v3.html draws it (the founder's yes, 25 Dec
 * 2026): above it is ahead, washed green, and below it behind, washed red. The side of the middle carries it, so it
 * reads without colour. For a figure measured from nought; never for a price, which has no middle.
 */
import { FootDays, scaleFor } from '@/components/ScreenKitCharts';

const signed = (value: number) => `${value > 0 ? '+' : ''}${value}%`;

/** The shape between the line and the middle on one side of it, crossing where the line crosses. */
function washOf(points: number[], side: 1 | -1, x: (place: number) => number, y: (value: number) => number): string {
  const spots: string[] = [];
  const add = (place: number, value: number) => spots.push(`${x(place).toFixed(2)} ${y(value).toFixed(2)}`);
  points.forEach((value, place) => {
    const before = points[place - 1];
    if (before !== undefined && before * value < 0) add(place - 1 + before / (before - value), 0);
    add(place, value * side > 0 ? value : 0);
  });
  return `M${spots.join(' L')} L${x(points.length - 1).toFixed(2)} ${y(0).toFixed(2)} L${x(0).toFixed(2)} ${y(0).toFixed(2)} Z`;
}

export function LevelChart({ points, days, label }: {
  /** Percent from level, one a day, oldest first. */
  points: number[];
  days: string[];
  /** What a screen reader hears for the chart. */
  label: string;
}) {
  if (points.length < 2) return null;
  const { marks, top, bottom } = scaleFor(Math.min(...points), Math.max(...points));
  const x = (place: number) => (place / (points.length - 1)) * 100;
  const y = (value: number) => (top === bottom ? 50 : ((top - value) / (top - bottom)) * 100);
  const last = points.length - 1;
  return (
    <div className="pb-[24px] pr-[48px]">
      <div className="relative h-[190px]" data-level-chart>
        <svg role="img" aria-label={label} viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible">
          {marks.map((mark) => (
            <line key={mark} data-level={mark === 0 || undefined} x1="0" x2="100" y1={y(mark).toFixed(2)} y2={y(mark).toFixed(2)} className={mark === 0 ? 'stroke-ink-3' : 'stroke-line'} strokeWidth={1} vectorEffect="non-scaling-stroke" />
          ))}
          <path data-wash="ahead" d={washOf(points, 1, x, y)} className="fill-positive" opacity={0.16} />
          <path data-wash="behind" d={washOf(points, -1, x, y)} className="fill-negative" opacity={0.16} />
          <path data-line="own" d={`M${points.map((value, place) => `${x(place).toFixed(2)} ${y(value).toFixed(2)}`).join(' L')}`} fill="none" className="stroke-ink" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
        </svg>
        <span aria-hidden className="absolute h-[12px] w-[12px] -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-panel bg-ink" style={{ left: '100%', top: `${y(points[last]!).toFixed(1)}%` }} />
        {marks.map((mark) => (
          <span key={mark} aria-hidden className="absolute left-full -translate-y-1/2 whitespace-nowrap pl-[10px] text-small tabular-nums text-ink-3" style={{ top: `${y(mark).toFixed(1)}%` }}>
            {mark === 0 ? 'Level' : signed(mark)}
          </span>
        ))}
        <FootDays days={days} />
      </div>
    </div>
  );
}
