'use client';

import { useMemo } from 'react';
import { HeadlineFigure } from '@/components/ScreenKit';
import { names } from '@/lib/market/heat-words';
import { moversStrip, moversWords, ownLabels, pastWords, type Mover, type OwnLabel } from '@/lib/market/movers';
import { formatMove, type MoveSide } from '@/lib/updates/flat-band';
import type { SignalRow } from '@/types/scanner';

const FILL: Record<MoveSide, string> = { up: 'bg-positive', down: 'bg-negative', flat: 'bg-ink-3' };
const FROM: Record<OwnLabel['from'], string> = { middle: '-translate-x-1/2', start: '', end: '-translate-x-full' };
/** How far up the plot a dot's middle is. */
const height = (up: number) => `calc(var(--pitch) * ${up + 0.5})`;
/** The reader's names listed with their moves: two lines at 320. */
const LISTED = 4;

/** Kept inside the card where the middle name is near an end. */
const lean = (at: number) => (at < 18 ? 'translate-x-[-12%]' : at > 82 ? 'translate-x-[-88%]' : '-translate-x-1/2');

function Own({ mine, waits }: { mine: Mover[]; waits: boolean }) {
  const shown = mine.length > LISTED ? mine.slice(0, LISTED - 1) : mine;
  return (
    <div className={`px-[16px] pb-[8px] text-sub ${waits ? 'min-h-[52px]' : ''}`}>
      {mine.length ? (
        <ul aria-label="Your names" className="flex flex-wrap items-center gap-x-[12px] gap-y-[4px] text-ink-2">
          {shown.map(({ symbol, move }) => (
            <li key={symbol} className="inline-flex items-center gap-[6px] whitespace-nowrap">
              <span aria-hidden className="h-[10px] w-[10px] shrink-0 rounded-full border-2 border-blue-info" />
              <span><b className="font-semibold text-ink">{symbol}</b> <span className="tabular-nums">{formatMove(move)}</span></span>
            </li>
          ))}
          {mine.length > shown.length ? <li className="whitespace-nowrap">{`and ${mine.length - shown.length} more`}</li> : null}
        </ul>
      ) : (
        <p className="text-ink-2">Names you hold or watch get a ring.</p>
      )}
    </div>
  );
}

/**
 * The Movers strip (kit-charts-lyra-draw-1-v3.html): was the day broad or narrow, and where the reader's names sit in it.
 * It draws from the rows the page already holds, so it is whole on the first paint. `waits` is for a reader whose names are
 * on this device and arrive a moment later: their place is kept, so nothing under the card moves.
 */
export function MoversStrip({ signals, own, waits }: { signals: readonly SignalRow[]; own: ReadonlySet<string>; waits: boolean }) {
  const strip = useMemo(() => moversStrip(signals, own), [signals, own]);
  const labels = useMemo(() => (strip ? ownLabels(strip.dots, own) : []), [strip, own]);
  if (!strip) return null;
  const { total, up, down, flat, unread, dots, end, past, middle, middleAt, tallest } = strip;
  const { day, source } = moversWords(signals);
  const mine = dots.filter((dot) => own.has(dot.symbol)).sort((a, b) => Math.abs(b.move) - Math.abs(a.move) || a.symbol.localeCompare(b.symbol));
  const aside = [...(flat ? [`${flat} did not move`] : []), ...(unread ? [`${names(unread)} not read`] : [])].join(' · ');
  const off = pastWords(past);
  return (
    <section aria-label="Movers strip" data-movers className="terminal-panel min-w-0 overflow-hidden rounded-panel [container-type:inline-size]">
      <h2 className="px-[16px] pb-[4px] pt-[12px] text-body font-[650] text-ink">Movers strip</h2>
      <p className="px-[16px] pb-[12px] text-sub text-ink-2">{`One dot a name, placed by its day's move · ${day}`}</p>
      <div className="px-[16px] pb-[8px]">
        {/* A narrow phone may need two lines: each count stays with its own word. */}
        <HeadlineFigure label={`The ${total} names Lyra scans`} value={`${up}\u00a0up\u00a0· ${down}\u00a0down`} />
        {aside ? <p className="mt-[2px] text-sub text-ink-2">{aside}</p> : null}
      </div>
      <div className="px-[24px] [--dot:5px] [--pitch:5.2px] [@container_(min-width:640px)]:[--dot:8px] [@container_(min-width:640px)]:[--pitch:9px]">
        <div
          role="img"
          aria-label={`${up} names rose, ${down} fell${flat ? ` and ${flat} did not move` : ''}. The middle move was ${formatMove(middle)}.`}
          className="relative mx-auto max-w-[640px] pb-[46px] pt-[34px]"
        >
          <div className="relative border-b border-line-strong" style={{ height: `calc(var(--pitch) * ${Math.max(10, tallest + 1)})` }}>
            <span className="absolute inset-y-0 left-1/2 border-l border-line-strong" />
            {dots.map(({ symbol, side, left, up: place }) => (
              <i
                key={symbol}
                data-mover={symbol}
                data-side={side}
                data-own={own.has(symbol) ? '' : undefined}
                className={`absolute -translate-x-1/2 translate-y-1/2 rounded-full ${own.has(symbol) ? 'z-10 h-[calc(var(--dot)+4px)] w-[calc(var(--dot)+4px)] border-2 border-blue-info bg-panel' : `h-[var(--dot)] w-[var(--dot)] ${FILL[side]}`}`}
                style={{ left: `${left}%`, bottom: height(place) }}
              />
            ))}
            {labels.map(({ symbol, left, up: place, row, from }) => (
              <span key={symbol}>
                <span className="absolute border-l border-blue-info" style={{ left: `${left}%`, top: row ? -4 : -18, bottom: `calc(var(--pitch) * ${place + 1} + 2px)` }} />
                <span data-own-label={symbol} className={`absolute whitespace-nowrap text-small font-semibold leading-[14px] text-ink ${FROM[from]} ${row ? '-top-[18px]' : '-top-[32px]'}`} style={{ left: `${left}%` }}>{symbol}</span>
              </span>
            ))}
            {[-1, -0.5, 0, 0.5, 1].map((share) => (
              <span key={share} className="absolute top-full mt-[4px] -translate-x-1/2 whitespace-nowrap text-small tabular-nums leading-[14px] text-ink-3" style={{ left: `${50 + share * 50}%` }}>
                {share === 0 ? '0' : `${share > 0 ? '+' : '-'}${Math.abs(share) * end}%`}
              </span>
            ))}
            <span className="absolute top-full mt-[20px] h-0 w-0 -translate-x-1/2 border-x-4 border-b-[6px] border-x-transparent border-b-ink" style={{ left: `${middleAt}%` }} />
            <span data-middle className={`absolute top-full mt-[28px] whitespace-nowrap text-small leading-[14px] text-ink ${lean(middleAt)}`} style={{ left: `${middleAt}%` }}>{`Median ${formatMove(middle)}`}</span>
          </div>
        </div>
      </div>
      {off ? <p className="px-[16px] pb-[8px] text-sub text-ink-2">{off}</p> : null}
      <Own mine={mine} waits={waits} />
      <p className="px-[16px] pb-[12px] text-small text-ink-3">{source}</p>
    </section>
  );
}
