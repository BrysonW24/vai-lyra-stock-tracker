/**
 * Pictures of a fall, as chart-drawdown-v3.html draws them (approved by the founder, 25 Dec 2026): a line that hangs
 * from its top edge with the space between washed red. The top edge is the highest close so far, so nothing is ever
 * drawn above it. The scale and the points come from `@/lib/fall-card`.
 *
 * Red here says a fall and never says it alone: every picture has its figure in words beside it.
 */
import Link from 'next/link';
import type { ReactNode } from 'react';
import { FootDays } from '@/components/ScreenKitCharts';
import type { FallPicture } from '@/lib/fall-card';

/** One or more runs of days that have a figure, as the line along them and the shape between it and the top. */
function shapes(depths: Array<number | null>, bottom: number): { line: string; wash: string } {
  const x = (place: number) => ((place / Math.max(1, depths.length - 1)) * 100).toFixed(2);
  const y = (depth: number) => ((Math.abs(depth) / bottom) * 100).toFixed(2);
  const first = depths.findIndex((depth) => depth !== null);
  const points = depths.flatMap((depth, place) => (depth === null ? [] : [`${x(place)} ${y(depth)}`]));
  const line = `M${points.join(' L')}`;
  return { line, wash: `${line} L100 0 L${x(Math.max(0, first))} 0 Z` };
}

/** Whether the line runs through the band just above the limit, where its name is written, along one end of the plot. */
function crosses(depths: number[], limit: number, bottom: number, end: 'left' | 'right'): boolean {
  const width = Math.ceil(depths.length * 0.3);
  const near = end === 'left' ? depths.slice(0, width) : depths.slice(-width);
  return near.some((depth) => Math.abs(depth) > limit - bottom * 0.13 && Math.abs(depth) < limit + bottom * 0.02);
}

/**
 * The large picture: 176px high, or 260 beside the tiles on a laptop (`wide`). The top line is named "Peak" and the
 * lines under it carry their depths. The reader's limit is dashed with its name written on it, on whichever side the
 * fall leaves clear. A dark label hangs from the deepest day.
 */
export function FallChart({ picture, label, wide = false }: { picture: FallPicture; label: string[]; wide?: boolean }) {
  const { depths, bottom, marks, days, worst, limitPct } = picture;
  if (depths.length < 2) return null;
  const { line, wash } = shapes(depths, bottom);
  const down = (depth: number) => `${((Math.abs(depth) / bottom) * 100).toFixed(2)}%`;
  const across = worst ? (worst.at / (depths.length - 1)) * 100 : 0;
  // A fall of nearly everything leaves no room under itself: its label sits over it.
  const under = worst ? Math.abs(depths[worst.at]!) / bottom <= 0.78 : true;
  const right = limitPct !== null && crosses(depths, limitPct, bottom, 'left') && !crosses(depths, limitPct, bottom, 'right');
  return (
    <div className="pb-[24px] pr-[48px]" data-fall-chart>
      <div className={`relative h-[176px] ${wide ? 'xl:h-[260px]' : ''}`}>
        <svg role="img" aria-label={label.join(' ')} viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible">
          {[0, ...marks].map((mark) => (
            <line key={mark} x1="0" x2="100" y1={(mark / bottom) * 100} y2={(mark / bottom) * 100} className="stroke-line" strokeWidth={1} vectorEffect="non-scaling-stroke" />
          ))}
          <path data-wash="fall" d={wash} className="fill-negative" opacity={0.1} />
          {limitPct !== null ? (
            <line data-line="limit" x1="0" x2="100" y1={(limitPct / bottom) * 100} y2={(limitPct / bottom) * 100} className="stroke-ink-3" strokeWidth={1.5} strokeDasharray="6 4" vectorEffect="non-scaling-stroke" />
          ) : null}
          <path data-line="own" d={line} fill="none" className="stroke-ink" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
        </svg>
        {[0, ...marks].map((mark) => (
          <span key={mark} aria-hidden className="absolute left-full -translate-y-1/2 whitespace-nowrap pl-[10px] text-small tabular-nums text-ink-3" style={{ top: down(mark) }}>
            {mark === 0 ? 'Peak' : `-${mark}%`}
          </span>
        ))}
        {limitPct !== null ? (
          <span aria-hidden data-limit-name={right ? 'right' : 'left'} className={`absolute -translate-y-[125%] whitespace-nowrap text-small text-ink-2 ${right ? 'right-0' : 'left-0'}`} style={{ top: down(limitPct) }}>
            Your limit
          </span>
        ) : null}
        {worst ? (
          <>
            <span aria-hidden className="absolute h-[12px] w-[12px] -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-panel bg-ink" style={{ left: `${across}%`, top: down(depths[worst.at]!) }} />
            {/* The room either side is shared in the point's own proportion, so the label stays over it and inside the plot. */}
            <span aria-hidden data-worst={under ? 'under' : 'over'} className="pointer-events-none absolute inset-x-0 z-10 flex" style={under ? { top: `calc(${down(depths[worst.at]!)} + 12px)` } : { bottom: `calc(100% - ${down(depths[worst.at]!)} + 12px)` }}>
              <span className="basis-0" style={{ flexGrow: across }} />
              <span className="flex-none whitespace-nowrap rounded-control bg-ink px-[8px] py-[4px] text-small leading-[1.3] tabular-nums text-panel">
                <b className="block font-semibold">{worst.day}</b>
                {worst.pct}
              </span>
              <span className="basis-0" style={{ flexGrow: 100 - across }} />
            </span>
          </>
        ) : null}
        <FootDays days={days} />
      </div>
    </div>
  );
}

/** The small picture in a tile: 36px high, the line in red, the limit dashed. Silent, as the words under it say the same. */
export function FallSpark({ depths, bottom, limitPct }: { depths: Array<number | null>; bottom: number; limitPct: number | null }) {
  if (depths.filter((depth) => depth !== null).length < 2) return null;
  const { line, wash } = shapes(depths, bottom);
  return (
    <svg aria-hidden viewBox="0 0 100 100" preserveAspectRatio="none" className="block h-[36px] w-full overflow-visible">
      <path data-wash="fall" d={wash} className="fill-negative" opacity={0.14} />
      <line x1="0" x2="100" y1="0" y2="0" className="stroke-line-strong" strokeWidth={1} vectorEffect="non-scaling-stroke" />
      {limitPct !== null ? <line data-line="limit" x1="0" x2="100" y1={(limitPct / bottom) * 100} y2={(limitPct / bottom) * 100} className="stroke-ink-3" strokeWidth={1} strokeDasharray="3 3" vectorEffect="non-scaling-stroke" /> : null}
      <path data-line="down" d={line} fill="none" className="stroke-negative" strokeWidth={1.75} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

/**
 * A row under the picture, as the drawing sets it: 52px, a 16px name with one small line under it, then a figure or
 * whatever `end` is. With `onClick` the whole row is the button.
 */
export function FallRow({ name, second, value, end, onClick, href }: { name: string; second?: string; value?: string; end?: ReactNode; onClick?: () => void; href?: string }) {
  const look = 'flex min-h-[52px] w-full items-center justify-between gap-[12px] py-[6px] text-left';
  const inside = (
    <>
      <span className="min-w-0">
        <span className="block break-words text-body font-semibold leading-[1.3] text-ink">{name}</span>
        {second ? <span className="block text-small leading-[1.4] text-ink-3">{second}</span> : null}
      </span>
      {value ? <span className="shrink-0 text-body font-semibold tabular-nums text-ink">{value}</span> : null}
      {end}
    </>
  );
  return (
    <li className="border-b border-line last:border-b-0">
      {onClick ? <button type="button" onClick={onClick} className={look}>{inside}</button> : href ? <Link href={href} prefetch={false} className={look}>{inside}</Link> : <div className={look}>{inside}</div>}
    </li>
  );
}
