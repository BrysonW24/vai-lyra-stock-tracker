import { DOT, Foot, LINE, MARK, lineOf, pct } from '@/components/goal/plot-parts';
import { halfTick, monthWords, pathScale, shortAmount } from '@/lib/goal-chart';
import type { PathPoint } from '@/lib/goal-setup';
import { formatWholeCurrency } from '@/lib/format';

/** goal-setup-v3.html's picture: arithmetic on the reader's own four answers, no history in it. */
export function GoalPath({ points, startDay, endDay, months, currency }: { points: PathPoint[]; startDay: string; endDay: string; months: number; currency: string }) {
  const last = points[points.length - 1]!;
  const { top, marks } = pathScale(Math.max(...points.map((point) => Math.max(point.path, point.paidIn))));
  const y = (value: number) => ((top - value) / top) * 100;
  const money = (value: number) => formatWholeCurrency(value, currency);
  return (
    <div className="mb-[24px] ml-[16px] mr-[48px]">
      <div data-goal-path className="relative h-[176px]">
        <svg role="img" aria-label={`From ${money(points[0]!.path)} in ${monthWords(startDay)} to ${money(last.path)} in ${monthWords(endDay)}. You put in ${money(last.paidIn)} of it.`} viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible">
          {marks.map((value) => (
            <line key={value} x1="0" x2="100" y1={y(value).toFixed(1)} y2={y(value).toFixed(1)} className="stroke-line" strokeWidth={1} vectorEffect="non-scaling-stroke" />
          ))}
          <path d={`${lineOf(points, (i) => y(points[i]!.path))} ${[...points].reverse().map((point) => `L${(point.at * 100).toFixed(1)} ${y(point.paidIn).toFixed(1)}`).join(' ')} Z`} className="fill-positive" fillOpacity={0.16} />
          <path d={lineOf(points, (i) => y(points[i]!.path))} {...LINE} className="stroke-ink-3" strokeWidth={1.5} strokeDasharray="6 4" />
          <path d={lineOf(points, (i) => y(points[i]!.paidIn))} {...LINE} className="stroke-ink" strokeWidth={2} />
        </svg>
        {marks.map((value) => (
          <span key={value} aria-hidden className={MARK} style={{ top: pct(y(value)) }}>{shortAmount(value)}</span>
        ))}
        <span aria-hidden className={`${DOT} bg-ink`} style={{ left: '100%', top: pct(y(last.path)) }} />
        <Foot start={monthWords(startDay)} middle={halfTick(startDay, months)} endDay={endDay} />
      </div>
    </div>
  );
}
