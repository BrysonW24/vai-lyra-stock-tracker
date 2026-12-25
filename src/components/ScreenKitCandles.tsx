'use client';

/**
 * Candle bars and the shares-traded strip under them, as chart-candles-v3.html draws them (the founder's yes, 25 Dec
 * 2026): one bar a day or a week, hollow when it ended higher than it opened and filled when it ended lower, so it
 * reads without colour. Up to about 65 bars on a phone; longer spans group the days, and the caller says so. For one
 * stock on its own page, never a row or a tile, where the line belongs.
 *
 * A place with no `range` keeps its room and has no bar: nothing is drawn in its place, and the caller says why.
 */
import type { CSSProperties, MouseEvent } from 'react';
import { FootDays, NumberDot } from '@/components/ScreenKitCharts';

export interface CandleBar {
  range: { open: number; high: number; low: number } | null;
  close: number;
  shares: number | null;
  /** What the bubble over a chosen bar says: "Tue 1 Dec" over "Closed 182.41". */
  name: string;
  says: string;
  /** The same bar in full, for a screen reader. */
  heard: string;
}

/** Under this many bars a bar stays as wide as if there were this many, so four days are not four slabs. */
const ROOMY = 12;
const BAR_SHARE = 0.62;

const box = (left: number, right: number, top: number, bottom: number) => `M${left.toFixed(2)} ${top.toFixed(2)} L${right.toFixed(2)} ${top.toFixed(2)} L${right.toFixed(2)} ${bottom.toFixed(2)} L${left.toFixed(2)} ${bottom.toFixed(2)} Z`;

/**
 * The chart is one control, not one a bar: on a 320px phone a month's bars are 9px apart. A press or a drag chooses the
 * nearest bar, and the arrow keys walk along them. It is a range input laid over the plot, so a screen reader can walk
 * it too. The page still scrolls when a finger on it moves up or down.
 */
export function CandlesChart({ bars, marks, markWords, days, label, chosen, onChoose, pins = [], sharesWords }: {
  bars: CandleBar[];
  /** Prices for the gridlines, top first. Every bar must fit between the first and the last. */
  marks: number[];
  markWords: (mark: number) => string;
  days: string[];
  /** What a screen reader hears for the chart. */
  label: string;
  chosen: number | null;
  onChoose: (place: number) => void;
  /** Numbered dots, each over its own bar's highest price. */
  pins?: Array<{ at: number; number: number }>;
  sharesWords: (count: number) => string;
}) {
  if (bars.length === 0 || marks.length < 2) return null;
  const top = marks[0]!;
  const bottom = marks[marks.length - 1]!;
  const slot = 100 / bars.length;
  const half = (100 / Math.max(bars.length, ROOMY)) * BAR_SHARE * 0.5;
  const x = (place: number) => (place + 0.5) * slot;
  const y = (price: number) => ((top - price) / (top - bottom)) * 100;
  const shapes = { up: { thin: '', body: '' }, down: { thin: '', body: '' }, flat: { thin: '', body: '' } };
  bars.forEach((bar, place) => {
    if (!bar.range) return;
    const { open, high, low } = bar.range;
    const shape = shapes[bar.close > open ? 'up' : bar.close < open ? 'down' : 'flat'];
    shape.thin += `M${x(place).toFixed(2)} ${y(high).toFixed(2)} L${x(place).toFixed(2)} ${y(low).toFixed(2)} `;
    shape.body += `${box(x(place) - half, x(place) + half, y(Math.max(open, bar.close)), y(Math.min(open, bar.close)))} `;
  });
  const most = Math.max(0, ...bars.map((bar) => bar.shares ?? 0));
  const at = chosen !== null && bars[chosen] ? chosen : null;
  const open = at === null ? null : bars[at]!;
  const highest = open ? y(open.range?.high ?? open.close) : 0;
  const lowest = open ? y(open.range?.low ?? open.close) : 0;
  // The bubble takes the side of the bar with more room, and never leaves the plot. Over a bar it clears its dot.
  const under = 100 - lowest >= highest;
  const clear = !under && pins.some((pin) => pin.at === at) ? 30 : 8;
  const bubble = under ? { top: `min(calc(${lowest.toFixed(1)}% + 8px), calc(100% - 44px))` } : { bottom: `min(calc(${(100 - highest).toFixed(1)}% + ${clear}px), calc(100% - 44px))` };
  const chooseAt = (event: MouseEvent<HTMLInputElement>) => {
    const area = event.currentTarget.getBoundingClientRect();
    if (area.width === 0) return;
    const place = Math.min(bars.length - 1, Math.max(0, Math.floor(((event.clientX - area.left) / area.width) * bars.length)));
    if (place !== at) onChoose(place);
  };
  const last = bars.length - 1;
  return (
    <div className="grid gap-[8px]">
      <div className="pb-[24px] pr-[48px]">
        <div className="relative h-[190px]" data-candles>
          <svg role="img" aria-label={label} viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible">
            {marks.map((mark) => (
              <line key={mark} x1="0" x2="100" y1={y(mark).toFixed(2)} y2={y(mark).toFixed(2)} className="stroke-line" strokeWidth={1} vectorEffect="non-scaling-stroke" />
            ))}
            {at === null ? null : <line data-guide x1={x(at).toFixed(2)} x2={x(at).toFixed(2)} y1="0" y2="100" className="stroke-line-strong" strokeWidth={1} vectorEffect="non-scaling-stroke" />}
            {(['up', 'down', 'flat'] as const).map((way) =>
              shapes[way].thin ? (
                <g key={way} data-bars={way} className={{ up: 'stroke-positive', down: 'stroke-negative', flat: 'stroke-ink-3' }[way]} strokeWidth={1.5} strokeLinejoin="miter">
                  <path d={shapes[way].thin} fill="none" vectorEffect="non-scaling-stroke" />
                  <path d={shapes[way].body} className={{ up: 'fill-panel', down: 'fill-negative', flat: 'fill-panel' }[way]} vectorEffect="non-scaling-stroke" />
                </g>
              ) : null,
            )}
          </svg>
          {marks.map((mark) => (
            <span key={mark} aria-hidden className="absolute left-full -translate-y-1/2 whitespace-nowrap pl-[10px] text-small tabular-nums text-ink-3" style={{ top: `${y(mark).toFixed(1)}%` }}>
              {markWords(mark)}
            </span>
          ))}
          <FootDays days={days} />
          {pins.map((pin) => {
            const bar = bars[pin.at];
            if (!bar) return null;
            return (
              <span key={pin.number} data-pin="number" className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-1/2" style={{ left: `${x(pin.at).toFixed(2)}%`, top: `max(10px, calc(${y(bar.range?.high ?? bar.close).toFixed(1)}% - 14px))` }}>
                <NumberDot number={pin.number} />
              </span>
            );
          })}
          {open ? (
            <span aria-hidden data-bubble={under ? 'under' : 'over'} className="pointer-events-none absolute inset-x-0 z-20 flex" style={bubble}>
              <span className="basis-0" style={{ flexGrow: x(at!) }} />
              <span className="max-w-full flex-none rounded-control bg-ink px-[8px] py-[4px] text-small leading-[1.3] text-panel">
                <b className="block font-semibold">{open.name}</b>
                {open.says}
              </span>
              <span className="basis-0" style={{ flexGrow: 100 - x(at!) }} />
            </span>
          ) : null}
          <input
            type="range"
            min={0}
            max={last}
            step={1}
            value={at ?? last}
            onChange={(event) => onChoose(Number(event.target.value))}
            // A key press on the control arrives as a click with no place on the screen.
            onClick={(event) => (event.detail === 0 ? undefined : chooseAt(event))}
            // A browser may start its own drag only from the thumb, so a finger held down anywhere follows the bars too.
            onPointerMove={(event) => (event.buttons === 1 ? chooseAt(event) : undefined)}
            aria-label="Bar to read"
            aria-valuetext={bars[at ?? last]!.heard}
            // Its thumb is one bar wide, so the browser's own drag lands on the bar under the finger.
            style={{ '--bar': `${slot}%`, touchAction: 'pan-y' } as CSSProperties}
            className="peer absolute inset-0 z-10 m-0 h-full w-full cursor-pointer appearance-none bg-transparent opacity-0 [&::-moz-range-thumb]:h-full [&::-moz-range-thumb]:w-[var(--bar)] [&::-webkit-slider-runnable-track]:h-full [&::-webkit-slider-thumb]:h-full [&::-webkit-slider-thumb]:w-[var(--bar)] [&::-webkit-slider-thumb]:appearance-none"
          />
          <span aria-hidden className="pointer-events-none absolute -inset-[4px] rounded-control peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-blue-focus" />
        </div>
      </div>
      {most > 0 ? (
        <div>
          <p className="text-sub text-ink-2">Shares traded</p>
          <div className="mt-[8px] pr-[48px]">
            <div className="relative h-[44px]" data-shares>
              <svg aria-hidden viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible">
                <line x1="0" x2="100" y1="0" y2="0" className="stroke-line" strokeWidth={1} vectorEffect="non-scaling-stroke" />
                <line x1="0" x2="100" y1="100" y2="100" className="stroke-line" strokeWidth={1} vectorEffect="non-scaling-stroke" />
                {bars.map((bar, place) => (bar.shares ? <path key={place} data-traded={place} d={box(x(place) - half, x(place) + half, 100 - (bar.shares / most) * 100, 100)} className="fill-ink-3" opacity={place === at ? 1 : 0.45} /> : null))}
              </svg>
              <span aria-hidden className="absolute left-full top-0 -translate-y-1/2 whitespace-nowrap pl-[10px] text-small tabular-nums text-ink-3">{sharesWords(most)}</span>
              <span aria-hidden className="absolute left-full top-full -translate-y-1/2 whitespace-nowrap pl-[10px] text-small tabular-nums text-ink-3">0</span>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

/** What hollow and filled mean, and with `number` what a numbered dot is ("Its row under What is new"). */
export function CandleKeys({ number, numberName }: { number?: number; numberName?: string }) {
  const item = 'inline-flex min-h-[24px] items-center gap-[6px]';
  return (
    <ul aria-label="What the bars mean" className="flex flex-wrap gap-x-[12px] gap-y-[4px] text-small text-ink-2">
      <li className={item}><span aria-hidden className="h-[10px] w-[10px] shrink-0 rounded-[2px] border-2 border-positive bg-panel" />Hollow: ended higher</li>
      <li className={item}><span aria-hidden className="h-[10px] w-[10px] shrink-0 rounded-[2px] bg-negative" />Filled: ended lower</li>
      {number !== undefined && numberName ? <li className={item}><NumberDot number={number} />{numberName}</li> : null}
    </ul>
  );
}

/** Two bars with their parts named, as frame 3 draws "How to read one". */
export function CandleGuide() {
  const parts = [['Highest', 6], ['Closed', 28], ['Opened', 72], ['Lowest', 94]] as const;
  return (
    <div className="pb-[24px] pr-[72px]">
      <div className="relative h-[120px]">
        <svg role="img" aria-label="Two bars. The day it rose is hollow, with its close at the top of the box and its open at the bottom. The day it fell is filled, with its open at the top and its close at the bottom." viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible">
          <g className="fill-negative stroke-negative" strokeWidth={2} strokeLinejoin="miter">
            <path d="M25 6 L25 94" vectorEffect="non-scaling-stroke" />
            <path d={box(19, 31, 28, 72)} vectorEffect="non-scaling-stroke" />
          </g>
          <g className="fill-panel stroke-positive" strokeWidth={2} strokeLinejoin="miter">
            <path d="M75 6 L75 94" vectorEffect="non-scaling-stroke" />
            <path d={box(69, 81, 28, 72)} vectorEffect="non-scaling-stroke" />
          </g>
        </svg>
        {parts.map(([name, down]) => (
          <span key={name} aria-hidden className="absolute left-full -translate-y-1/2 whitespace-nowrap pl-[10px] text-small text-ink-3" style={{ top: `${down}%` }}>{name}</span>
        ))}
        {([['A day it fell', 25], ['A day it rose', 75]] as const).map(([name, left]) => (
          <span key={name} aria-hidden className="absolute top-full mt-[6px] -translate-x-1/2 whitespace-nowrap text-small text-ink-3" style={{ left: `${left}%` }}>{name}</span>
        ))}
      </div>
    </div>
  );
}
