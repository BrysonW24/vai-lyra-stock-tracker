import { DOT, Foot, LINE, MARK, lineOf, pct } from '@/components/goal/plot-parts';
import { currencyMark, monthWords, roadScale, roundly, shortAmount, yearTick } from '@/lib/goal-chart';
import type { MadeUp } from '@/lib/goal-made-up';
import type { MarketRun } from '@/lib/goal-outcomes';
import { formatWholeCurrency } from '@/lib/format';

type ReadyRange = Extract<MadeUp, { status: 'ready' }>;

/** goal-range-of-outcomes-v3.html's picture: 8 in 10 made-up markets, with some of them drawn behind. Never a middle line alone. */
export function MadeUpFan({ range }: { range: ReadyRange }) {
  const { goalAmount, currency, months, badRun, thinLines } = range;
  const points = range.points.map((point) => ({ ...point, at: point.month / months }));
  const last = points[points.length - 1]!;
  const { top, marks } = roadScale(Math.max(...points.map((point) => point.high)), goalAmount);
  const mark = currencyMark(currency);
  const money = (value: number) => formatWholeCurrency(value, currency);
  const y = (value: number) => ((top - value) / top) * 100;
  const start = y(points[0]!.middle);
  const goal = y(goalAmount);
  // Beside the dot at Now when the two are at the same height, so the name never covers it.
  const beside = Math.abs(goal - start) < 14;
  const years = badRun.points.map(({ month }) => ({ at: month / months }));
  const wide = marks.some((value) => shortAmount(value, mark).length > 6);
  return (
    <div className={`mb-[24px] ml-[16px] lg:mb-[36px] ${wide ? 'mr-[72px]' : 'mr-[60px]'}`}>
      <div data-made-up-fan className="relative h-[176px] lg:h-[280px]">
        {/* A market can pass the top of the scale. Its line stops there, so the range keeps its size. */}
        <svg
          role="img"
          aria-label={`Some of the ${range.markets.toLocaleString('en-US')} made-up markets, from ${money(points[0]!.middle)} now to ${monthWords(range.endDay)}. 8 in 10 ended between ${money(roundly(last.low))} and ${money(roundly(last.high))}. The goal is ${money(goalAmount)}.`}
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          className="absolute inset-0 h-full w-full overflow-hidden"
        >
          {marks.map((value) => (
            <line key={value} x1="0" x2="100" y1={y(value).toFixed(1)} y2={y(value).toFixed(1)} className="stroke-line" strokeWidth={1} vectorEffect="non-scaling-stroke" />
          ))}
          <path data-band d={`${lineOf(points, (i) => y(points[i]!.high))} ${[...points].reverse().map((point) => `L${(point.at * 100).toFixed(1)} ${y(point.low).toFixed(1)}`).join(' ')} Z`} className="fill-series-1" fillOpacity={0.14} />
          {thinLines.map((line, i) => (
            <path key={i} data-thin d={lineOf(years, (at) => y(line[at]!))} {...LINE} className="stroke-series-1" strokeWidth={1} strokeOpacity={0.22} />
          ))}
          <path d={lineOf(points, (i) => y(points[i]!.high))} {...LINE} className="stroke-series-1" strokeWidth={2} />
          <path d={lineOf(points, (i) => y(points[i]!.low))} {...LINE} className="stroke-series-1" strokeWidth={2} />
          <line x1="0" x2="100" y1={goal.toFixed(1)} y2={goal.toFixed(1)} className="stroke-ink-3" strokeWidth={1.5} strokeDasharray="6 4" vectorEffect="non-scaling-stroke" />
        </svg>
        {marks.map((value) => (
          <span key={value} aria-hidden className={MARK} style={{ top: pct(y(value)) }}>{shortAmount(value, mark)}</span>
        ))}
        <span aria-hidden className="absolute whitespace-nowrap text-small text-ink-2" style={{ top: pct(goal), left: beside ? 12 : 0, transform: 'translateY(-125%)' }}>Your goal</span>
        <span aria-hidden className={`${DOT} bg-ink`} style={{ left: 0, top: pct(start) }} />
        {[last.high, last.low].map((value, i) => (
          <span key={i} aria-hidden className={`${DOT} bg-series-1`} style={{ left: '100%', top: pct(y(value)) }} />
        ))}
        <Foot start="Now" middle={yearTick(range.startDay, months)} endDay={range.endDay} />
      </div>
    </div>
  );
}

/** One market on its own, on the scale it shares with the other. `top` is that scale's highest figure. */
export function RunLine({ run, top, goalAmount, label }: { run: MarketRun; top: number; goalAmount: number; label: string }) {
  const end = run.points[run.points.length - 1]!.month;
  const points = run.points.map((point) => ({ ...point, at: point.month / end }));
  const y = (value: number) => ((top - value) / top) * 100;
  return (
    <div className="relative h-[112px]">
      <svg role="img" aria-label={label} viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible">
        <line x1="0" x2="100" y1="100" y2="100" className="stroke-line" strokeWidth={1} vectorEffect="non-scaling-stroke" />
        <line x1="0" x2="100" y1={y(goalAmount).toFixed(1)} y2={y(goalAmount).toFixed(1)} className="stroke-ink-3" strokeWidth={1.5} strokeDasharray="6 4" vectorEffect="non-scaling-stroke" />
        <path d={lineOf(points, (i) => y(points[i]!.putIn))} {...LINE} className="stroke-ink-3" strokeWidth={1.5} />
        <path d={lineOf(points, (i) => y(points[i]!.worth))} {...LINE} className="stroke-series-1" strokeWidth={2} />
      </svg>
    </div>
  );
}
