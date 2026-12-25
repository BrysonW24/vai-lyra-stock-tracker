import { currencyMark, halfTick, monthWords, pathScale, roadScale, roundly, shortAmount, yearTick } from '@/lib/goal-chart';
import type { GoalRoad } from '@/lib/goal-road';
import type { PathPoint } from '@/lib/goal-setup';
import { formatWholeCurrency } from '@/lib/format';

/**
 * The two goal pictures. `RoadFan` is chart-goal-fan-v3.html's: how wide past stretches spread, never one line
 * to expect. `GoalPath` is goal-setup-v3.html's: arithmetic on the reader's own four answers, no history in it.
 */

type ReadyRoad = Extract<GoalRoad, { status: 'ready' }>;

const LINE = { fill: 'none', strokeLinejoin: 'round', strokeLinecap: 'round', vectorEffect: 'non-scaling-stroke' } as const;
const DOT = 'absolute h-[12px] w-[12px] -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-panel';
const FOOT = 'absolute top-full mt-[6px] whitespace-nowrap text-small text-ink-3';
const MARK = 'absolute left-full -translate-y-1/2 whitespace-nowrap pl-[10px] text-small tabular-nums text-ink-3';

const pct = (value: number) => `${value.toFixed(1)}%`;
const lineOf = (points: { at: number }[], y: (i: number) => number) => points.map((point, i) => `${i ? 'L' : 'M'}${(point.at * 100).toFixed(1)} ${y(i).toFixed(1)}`).join(' ');

function Foot({ start, middle, endDay }: { start: string; middle: { at: number; text: string }; endDay: string }) {
  return (
    <>
      <span aria-hidden className={`${FOOT} left-0`}>{start}</span>
      <span aria-hidden className={`${FOOT} -translate-x-1/2`} style={{ left: pct(middle.at * 100) }}>{middle.text}</span>
      <span aria-hidden className={`${FOOT} left-full -translate-x-full`}>{monthWords(endDay)}</span>
    </>
  );
}

export function RoadFan({ road, tall = false }: { road: ReadyRoad; /** 280px from the laptop up, as frame 4. */ tall?: boolean }) {
  const { points, goalAmount, currency } = road;
  const last = points[points.length - 1]!;
  const { top, marks } = roadScale(Math.max(...points.map((point) => point.high)), goalAmount);
  const mark = currencyMark(currency);
  const money = (value: number) => formatWholeCurrency(value, currency);
  const y = (value: number) => ((top - value) / top) * 100;
  const start = y(points[0]!.middle);
  const goal = y(goalAmount);
  // Beside the dot at Now when the two are at the same height, so the name never covers it.
  const beside = Math.abs(goal - start) < 14;
  const label = `From ${money(points[0]!.middle)} now to ${monthWords(road.endDay)}: 1 in 10 past stretches ended above ${money(roundly(last.high))}, half above ${money(roundly(last.middle))}, and 1 in 10 below ${money(roundly(last.low))}, with your goal at ${money(goalAmount)}`;
  // The drawing's 60px holds "A$500k"; "A$1.25M" needs a little more to stay inside the card.
  const wide = marks.some((value) => shortAmount(value, mark).length > 6);
  return (
    <div className={`ml-[16px] ${wide ? 'mr-[72px]' : 'mr-[60px]'} ${tall ? 'mb-[24px] lg:mb-[36px]' : 'mb-[24px]'}`}>
      <div data-road-fan className={`relative h-[176px] ${tall ? 'lg:h-[280px]' : ''}`}>
        <svg role="img" aria-label={label} viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible">
          {marks.map((value) => (
            <line key={value} x1="0" x2="100" y1={y(value).toFixed(1)} y2={y(value).toFixed(1)} className="stroke-line" strokeWidth={1} vectorEffect="non-scaling-stroke" />
          ))}
          <path data-band d={`${lineOf(points, (i) => y(points[i]!.high))} ${[...points].reverse().map((point) => `L${(point.at * 100).toFixed(1)} ${y(point.low).toFixed(1)}`).join(' ')} Z`} className="fill-series-1" fillOpacity={0.16} />
          <path d={lineOf(points, (i) => y(points[i]!.high))} {...LINE} className="stroke-series-1" strokeWidth={1.5} strokeDasharray="2 4" />
          <path d={lineOf(points, (i) => y(points[i]!.low))} {...LINE} className="stroke-series-1" strokeWidth={1.5} strokeDasharray="2 4" />
          <line data-goal x1="0" x2="100" y1={goal.toFixed(1)} y2={goal.toFixed(1)} className="stroke-ink-3" strokeWidth={1.5} strokeDasharray="6 4" vectorEffect="non-scaling-stroke" />
          <path data-middle d={lineOf(points, (i) => y(points[i]!.middle))} {...LINE} className="stroke-series-1" strokeWidth={2} />
        </svg>
        {marks.map((value) => (
          <span key={value} aria-hidden className={MARK} style={{ top: pct(y(value)) }}>{shortAmount(value, mark)}</span>
        ))}
        <span aria-hidden data-goal-name className="absolute whitespace-nowrap bg-panel pr-[4px] text-small text-ink-2" style={{ top: pct(goal), left: beside ? 12 : 0, transform: 'translateY(-125%)' }}>Your goal</span>
        <span aria-hidden className={`${DOT} bg-ink`} style={{ left: 0, top: pct(start) }} />
        {[last.high, last.middle, last.low].map((value, i) => (
          <span key={i} aria-hidden className={`${DOT} bg-series-1`} style={{ left: '100%', top: pct(y(value)) }} />
        ))}
        <Foot start="Now" middle={yearTick(road.startDay, road.months)} endDay={road.endDay} />
      </div>
    </div>
  );
}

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
