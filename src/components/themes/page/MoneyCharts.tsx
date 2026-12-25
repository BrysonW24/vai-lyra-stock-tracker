/**
 * The robotics drawing's pictures (index-sixth-2026-12-25.html), written for any theme: a crowd beside a few, money
 * by the month it went in, and growth against the line it must stay above.
 */
import type { Chart, Slot } from '@/lib/theme-facts';
import { BG, HATCH, TILE } from './chart-look';

type Of<K extends Chart['kind']> = Extract<Chart, { kind: K }>;

/** Squares of one colour in a block. The rows under the picture use the same size of square's worth. */
export function MiniSquares({ count, slot, across = 6 }: { count: number; slot: Slot; across?: number }) {
  return <span aria-hidden className="grid shrink-0 gap-[2px]" style={{ gridTemplateColumns: `repeat(${Math.min(across, count)}, 7px)` }}>{Array.from({ length: count }, (_, at) => <span key={at} className={`h-[7px] w-[7px] rounded-[2px] ${BG[slot]}`} />)}</span>;
}

export function Crowd({ chart, small }: { chart: Of<'crowd'>; small: boolean }) {
  const { many, few, each } = chart;
  const across = 18;
  const gap = small ? 1 : 3;
  // Each block starts as wide as its own gaps and shares the rest by its columns, so every square is the same size.
  const block = ({ name, count, slot }: Of<'crowd'>['many'], columns: number) => (
    <span key={name} className="grid content-start" style={{ gap: `${gap}px`, gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`, flexGrow: columns, flexBasis: `${(columns - 1) * gap}px` }}>
      {Array.from({ length: count }, (_, at) => <span key={at} className={`aspect-square ${small ? 'rounded-[1px]' : 'rounded-[3px]'} ${BG[slot]}`} />)}
    </span>
  );
  const picture = <div role={small ? undefined : 'img'} aria-label={small ? undefined : `${many.name}: ${many.count} squares. ${few.name}: ${few.count}. ${each}`} aria-hidden={small || undefined} className={`flex ${small ? 'gap-[4%]' : 'max-w-[460px] gap-[14px]'}`}>{block(many, across)}{block(few, few.count)}</div>;
  return small ? picture : <div>{picture}<p className="mt-[12px] text-small text-ink-3">{each}</p></div>;
}

const months = (at: string) => { const [year, month] = at.split('-').map(Number); return year! * 12 + month! - 1; };
const NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const monthName = (at: string) => `${NAMES[months(at) % 12]} ${at.slice(0, 4)}`;
/** Room above a line for a figure and a name on two lines, and below it for a figure and a name on one. */
const OVER = 48;
const UNDER = 34;

export function Timeline({ chart, small }: { chart: Of<'timeline'>; small: boolean }) {
  const all = chart.lanes.flatMap(({ slot, items }) => items.map((item) => ({ ...item, slot })));
  const most = Math.max(...all.map(({ value }) => value));
  // The circle's area is the money, so its width goes by the square root.
  const wide = (value: number, largest: number) => Math.round(Math.sqrt(value / most) * largest);
  const look = (slot: Slot, finished?: false) => (finished === false ? 'border-2 border-dashed border-series-2' : BG[slot]);
  if (small) return <div aria-hidden className="flex items-center gap-[3px]">{all.sort((a, b) => b.value - a.value).map(({ name, value, slot, finished }) => <span key={name} className={`aspect-square shrink rounded-full ${look(slot, finished)}`} style={{ flexBasis: `${wide(value, 34)}%` }} />)}</div>;
  const start = months(chart.from);
  const share = (at: string) => (months(at) - start) / (months(chart.to) - start);
  return (
    <div>
      {chart.lanes.map(({ name: lane, slot, items }) => {
        const over = items.some(({ words }) => words === 'over') ? OVER : 0;
        const under = items.some(({ words }) => words === 'under') ? UNDER : 0;
        const first = Math.max(...items.map(({ value }) => wide(value, 78))) / 2;
        // Two in one month go one under the other, so neither hides the other.
        const placed = items.reduce<{ item: (typeof items)[number]; middle: number; radius: number }[]>((done, item) => {
          const radius = wide(item.value, 78) / 2;
          const above = done.filter((other) => other.item.at === item.at).pop();
          return [...done, { item, radius, middle: above ? above.middle + above.radius + 8 + radius : over + first }];
        }, []);
        const tall = Math.max(...placed.map(({ middle, radius }) => middle + radius)) + under;
        return (
          <section key={lane} className="mb-[14px]">
            <h3 className="mb-[4px] text-small text-ink-3">{lane}</h3>
            <div className="relative mx-[12px]" style={{ height: `${tall}px` }}>
              <span aria-hidden className="absolute inset-x-0 h-px bg-line" style={{ top: `${over + first}px` }} />
              <ul>
                {placed.map(({ item: { at, text, name, words, finished }, middle, radius }) => {
                  const x = `${(share(at) * 100).toFixed(2)}%`;
                  const last = share(at) > 0.9;
                  const style = words === 'right' ? { left: `calc(${x} + ${radius + 8}px)`, right: '-12px', top: `${middle}px`, transform: 'translateY(-50%)' }
                    : words === 'left' ? { right: `calc(100% - ${x} + ${radius + 8}px)`, top: `${middle}px`, transform: 'translateY(-50%)', textAlign: 'right' as const }
                      : { ...(last ? { right: '-12px', textAlign: 'right' as const } : { left: x, transform: 'translateX(-50%)', textAlign: 'center' as const }), ...(words === 'over' ? { bottom: `calc(100% - ${middle - radius - 3}px)` } : { top: `${middle + radius + 3}px` }) };
                  return (
                    <li key={name}>
                      <span aria-hidden className={`absolute -translate-x-1/2 -translate-y-1/2 rounded-full ${look(slot, finished)}`} style={{ left: x, top: `${middle}px`, width: `${radius * 2}px`, height: `${radius * 2}px` }} />
                      <span className={`absolute text-small leading-[1.2] text-ink-2 ${words === 'over' ? 'max-w-[76px]' : ''}`} style={style}><b className="block whitespace-nowrap tabular-nums text-ink">{text}</b> {name}<span className="sr-only">, {monthName(at)}</span></span>
                    </li>
                  );
                })}
              </ul>
            </div>
          </section>
        );
      })}
      <p aria-hidden className="relative mx-[12px] h-[18px] text-small text-ink-3">
        {chart.marks.map((at) => <span key={at} className={`absolute whitespace-nowrap ${share(at) === 0 ? '-left-[12px]' : share(at) === 1 ? '-right-[12px]' : '-translate-x-1/2'}`} style={share(at) > 0 && share(at) < 1 ? { left: `${share(at) * 100}%` } : undefined}>{monthName(at)}</span>)}
      </p>
    </div>
  );
}

export function Growth({ chart, small }: { chart: Of<'growth'>; small: boolean }) {
  const top = Math.max(chart.line, ...chart.rows.map(({ pct }) => pct)) * 1.08;
  const tall = (pct: number) => `${(pct / top) * 100}%`;
  const plot = (
    <span className={`relative flex items-end ${small ? `gap-[12%] px-[8%] ${TILE}` : 'h-[120px] gap-[20px] px-[12px] min-[375px]:gap-[36px] min-[375px]:px-[26px] lg:h-[170px]'}`}>
      {chart.rows.map(({ name, pct, forecast }) => (
        <span key={name} className={`relative min-w-0 flex-1 ${forecast ? 'border-2 border-series-1' : 'bg-series-1'}`} style={{ ...(forecast ? HATCH : {}), height: tall(pct) }}>
          {small ? null : <b className="absolute left-1/2 top-[14px] -translate-x-1/2 rounded-[4px] bg-panel px-[6px] py-px text-sub tabular-nums text-ink">{pct}%</b>}
        </span>
      ))}
      <span className="absolute inset-x-0 border-t-2 border-dashed border-negative" style={{ bottom: tall(chart.line) }} />
    </span>
  );
  if (small) return <span aria-hidden className="block">{plot}</span>;
  return (
    <div role="img" aria-label={`${chart.rows.map(({ name, pct, forecast }) => `${name}: ${pct}%${forecast ? ', a forecast' : ''}`).join('. ')}. The line is ${chart.line}%.`}>
      {plot}
      <span className="mt-[6px] flex gap-[20px] px-[12px] min-[375px]:gap-[36px] min-[375px]:px-[26px]">{chart.rows.map(({ name }) => <span key={name} className="min-w-0 flex-1 whitespace-nowrap text-center text-small text-ink-3">{name}</span>)}</span>
    </div>
  );
}
