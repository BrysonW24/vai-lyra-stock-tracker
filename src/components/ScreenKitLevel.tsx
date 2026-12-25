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

export const RSI_OVERSOLD = 30;
export const RSI_OVERBOUGHT = 70;
const RSI_WORDS = 'absolute -translate-x-1/2 whitespace-nowrap text-center max-[359px]:w-min max-[359px]:whitespace-normal';

/**
 * One RSI reading on its line from 0 to 100, with 30 and 70 marked (learn-topic-v3.html, lyra-stock-page's piece from
 * the Topics page). For today's reading alone: no daily RSI is stored, so there is no line of past days to draw.
 * `name` is whose reading it is, as a screen reader hears it ("RSI of LOW", or "A made-up RSI reading" for a sample).
 * A reading that is not a number draws nothing.
 */
export function RsiReading({ reading, name }: { reading: number; name: string }) {
  if (!Number.isFinite(reading)) return null;
  const at = Math.min(100, Math.max(0, reading));
  const where = at >= RSI_OVERBOUGHT ? 'at or above 70, overbought' : at <= RSI_OVERSOLD ? 'at or below 30, oversold' : 'between the two levels';
  return (
    <div data-rsi-reading className="pb-[4px] pt-[8px]">
      <div role="img" aria-label={`${name}: ${Math.round(at)} on a line from 0 to 100, ${where}. Oversold is 30, overbought is 70.`} className="relative mx-[8px] h-[28px]">
        <span className="absolute inset-x-0 top-[10px] h-[8px] rounded-full bg-track" />
        {[RSI_OVERSOLD, RSI_OVERBOUGHT].map((level) => (
          <span key={level} data-level={level} className="absolute top-[4px] h-[20px] w-[2px] -translate-x-1/2 bg-ink-3" style={{ left: `${level}%` }} />
        ))}
        <span data-reading className="absolute top-[14px] h-[14px] w-[14px] -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-panel bg-ink" style={{ left: `${at}%` }} />
      </div>
      {/* On the smallest phone each word goes over its figure, so "Overbought 70" never meets "100". */}
      <div aria-hidden className="relative mx-[8px] h-[18px] text-xs tabular-nums text-ink-3 max-[359px]:h-[34px]">
        <span className="absolute left-0">0</span>
        <span className={RSI_WORDS} style={{ left: `${RSI_OVERSOLD}%` }}>Oversold 30</span>
        <span className={RSI_WORDS} style={{ left: `${RSI_OVERBOUGHT}%` }}>Overbought 70</span>
        <span className="absolute right-0">100</span>
      </div>
    </div>
  );
}
