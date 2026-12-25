'use client';

import { useMemo, useRef, type KeyboardEvent, type MouseEvent } from 'react';
import { dotLabels, nearestDot, wholeDollars, type DotLabel, type Side, type Size, type StockDots } from '@/lib/market/dot-plot';

/** The narrowest plot a phone gives (320 wide), and the narrowest a laptop does. Wider screens have more room, never less. */
const PHONE: Size = { width: 222, height: 260 };
const LAPTOP: Size = { width: 464, height: 420 };

const BESIDE: Record<Side, string> = {
  right: 'translate(10px, -50%)',
  left: 'translate(calc(-100% - 11px), -50%)',
  below: 'translate(-50%, 7px)',
  above: 'translate(-50%, calc(-100% - 7px))',
};
const percent = (tick: number) => `${tick > 0 ? '+' : ''}${tick.toLocaleString('en-US')}%`;

/**
 * One dot a name (chart-scatter-v3.html, `dots` and `corner`): small and hollow, blue and filled for one you hold, a thick
 * ring for the one pressed. The whole plot is one button, so a small dot still takes a full finger: the nearest dot within
 * 22 points of the press is chosen, and the arrow keys go from name to name. A plot of one name is a button only while
 * another name is open (one from a strip under it): pressing the name already open would do nothing.
 */
export function DotPlot({ plot, held, picked, onPick }: { plot: StockDots; held: ReadonlySet<string>; picked: string | null; onPick: (symbol: string) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const { dots, cost, move, middle } = plot;
  const across = (value: number) => ((value - cost.start) / (cost.end - cost.start)) * 100;
  const down = (value: number) => 100 - ((value - move.start) / (move.end - move.start)) * 100;
  const only = dots.length === 1 ? dots[0]!.symbol : null;
  const middleAt = middle === null ? null : across(middle);
  const labels = useMemo(() => {
    const say = (size: Size, most: number) => dotLabels(dots, size, { most, held, picked, middle: middleAt });
    return { phone: say(PHONE, 6), laptop: say(LAPTOP, 11) };
  }, [dots, held, middleAt, picked]);

  const press = (event: MouseEvent) => {
    const at = box.current!.getBoundingClientRect();
    const dot = nearestDot(dots, { x: event.clientX - at.left, y: event.clientY - at.top }, at);
    if (dot) onPick(dot.symbol);
  };
  const step = (event: KeyboardEvent) => {
    const by = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (!by) return;
    event.preventDefault();
    // A held key is one step: each choice is kept in the address's entry, and Safari refuses too many of those at once.
    if (event.repeat) return;
    const now = dots.findIndex((dot) => dot.symbol === picked);
    onPick(dots[now < 0 ? 0 : (now + by + dots.length) % dots.length]!.symbol);
  };
  const names = (shown: DotLabel[], where: string) =>
    shown.map(({ symbol, side }) => {
      const dot = dots.find((one) => one.symbol === symbol)!;
      return (
        <span key={`${where} ${symbol}`} data-dot-label={symbol} className={`absolute whitespace-nowrap text-small ${symbol === picked ? 'z-10 font-semibold text-ink' : 'text-ink-2'} ${where}`} style={{ left: `${dot.left}%`, top: `${dot.top}%`, transform: BESIDE[side] }}>
          {symbol}
        </span>
      );
    });

  return (
    <div ref={box} data-dot-plot className="relative mb-[24px] ml-[16px] mr-[48px] mt-[8px] h-[260px] [@container_(min-width:900px)]:h-[420px]">
      <div aria-hidden>
        {middleAt !== null ? <span data-corner className="absolute left-0 top-0 bg-positive opacity-[0.08]" style={{ width: `${middleAt}%`, height: `${down(0)}%` }} /> : null}
        {move.ticks.map((tick) => (
          <span key={tick}>
            <span className={`absolute inset-x-0 border-t ${tick === 0 ? 'border-line-strong' : 'border-line'}`} style={{ top: `${down(tick)}%` }} />
            <span className="absolute left-full -translate-y-1/2 whitespace-nowrap pl-[10px] text-small tabular-nums text-ink-3" style={{ top: `${down(tick)}%` }}>{percent(tick)}</span>
          </span>
        ))}
        {cost.ticks.map((tick) => (
          <span key={tick} className="absolute top-full mt-[6px] -translate-x-1/2 text-small tabular-nums text-ink-3" style={{ left: `${across(tick)}%` }}>{tick.toLocaleString('en-US')}</span>
        ))}
        {middleAt !== null ? <span className="absolute inset-y-0 border-l-[1.5px] border-dashed border-ink-3" style={{ left: `${middleAt}%` }} /> : null}
        {dots.map(({ symbol, left, top }) => {
          const look = symbol === picked ? 'z-10 h-[15px] w-[15px] border-4 border-ink bg-panel' : held.has(symbol) ? 'h-[13px] w-[13px] border-2 border-panel bg-series-1' : 'h-[9px] w-[9px] border-[1.5px] border-ink-3 bg-panel';
          return <i key={symbol} data-dot={symbol} className={`absolute -translate-x-1/2 -translate-y-1/2 rounded-full ${look}`} style={{ left: `${left}%`, top: `${top}%` }} />;
        })}
        {names(labels.phone, '[@container_(min-width:900px)]:hidden')}
        {names(labels.laptop, 'hidden [@container_(min-width:900px)]:block')}
      </div>
      {only !== null && only === picked ? null : (
        <button
          type="button"
          onClick={only === null ? press : () => onPick(only)}
          onKeyDown={only === null ? step : undefined}
          aria-label={only === null ? `${dots.length} names as dots, by their move over 3 months and what they cost for each $1 of profit. The left and right arrow keys go from name to name.` : `Choose ${only}, the one name on the chart`}
          className="absolute -inset-[12px] z-20 cursor-pointer rounded-control focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-focus"
        />
      )}
    </div>
  );
}

/** What each mark means. The middle name's own figure is here, so the dashed line is never a line with no number. */
export function DotKeys({ holds, middle }: { holds: boolean; middle: number | null }) {
  return (
    <ul aria-label="What the marks mean" className="flex flex-wrap gap-x-[12px] gap-y-[4px] text-small text-ink-2">
      {holds ? (
        <li className="inline-flex min-h-[24px] items-center gap-[6px]">
          <span aria-hidden className="h-[10px] w-[10px] shrink-0 rounded-full bg-series-1" />
          You hold
        </li>
      ) : null}
      <li className="inline-flex min-h-[24px] items-center gap-[6px]">
        <span aria-hidden className="h-[10px] w-[10px] shrink-0 rounded-full border-[1.5px] border-ink-3" />
        {holds ? 'Other names' : 'A name'}
      </li>
      {middle !== null ? (
        <li className="inline-flex min-h-[24px] items-center gap-[6px]">
          <span aria-hidden className="w-[16px] shrink-0 border-t-2 border-dashed border-ink-3" />
          {`Middle name, ${wholeDollars(middle)}`}
        </li>
      ) : null}
    </ul>
  );
}
