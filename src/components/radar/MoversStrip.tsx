'use client';

import { ChevronDown } from 'lucide-react';
import { useId, useMemo, useState, type CSSProperties } from 'react';
import { names } from '@/lib/market/heat-words';
import { ENOUGH_NAMES, moversStrip, moversWords, ownLabels, pastWords, type Mover, type OwnLabel } from '@/lib/market/movers';
import { formatMove, type MoveSide } from '@/lib/updates/flat-band';
import type { SignalRow } from '@/types/scanner';

const FILL: Record<MoveSide, string> = { up: 'bg-positive', down: 'bg-negative', flat: 'bg-ink-3' };
const FROM: Record<OwnLabel['from'], string> = { middle: '-translate-x-1/2', start: '', end: '-translate-x-full' };
/** What a phone keeps one tap down is always there on a wide card. */
const AWIDE = '[@container_(min-width:640px)]:block';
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
 *
 * On a phone it is slim, so the list or the chart under it is still on the first screen: the counts, the day, the source and the dots.
 * The names over the dots, the median, the reader's own moves and the source in full are one tap down. A wide card shows them all.
 */
export function MoversStrip({ signals, own, waits }: { signals: readonly SignalRow[]; own: ReadonlySet<string>; waits: boolean }) {
  const strip = useMemo(() => moversStrip(signals, own), [signals, own]);
  const labels = useMemo(() => (strip ? ownLabels(strip.dots, own) : []), [strip, own]);
  const [open, setOpen] = useState(false);
  const more = useId();
  if (!strip) {
    // Enough names were scanned and too few of their moves were read: said, so the card does not just go missing.
    // Under twenty names there is no strip to draw, and nothing is shown.
    if (signals.filter((signal) => !signal.sample).length < ENOUGH_NAMES) return null;
    return (
      <section aria-label="Movers strip" data-movers-unread className="terminal-panel min-w-0 rounded-panel px-[16px] py-[12px]">
        <h2 className="text-small font-semibold text-ink-2">Movers strip</h2>
        <p role="status" className="text-sub text-ink-2">The day&apos;s moves could not be read for enough names to draw it.</p>
      </section>
    );
  }
  const { total, up, down, flat, unread, dots, end, past, middle, middleAt, tallest } = strip;
  const { day, source } = moversWords(signals);
  const mine = dots.filter((dot) => own.has(dot.symbol)).sort((a, b) => Math.abs(b.move) - Math.abs(a.move) || a.symbol.localeCompare(b.symbol));
  const aside = [...(flat ? [`${flat} did not move`] : []), ...(unread ? [`${names(unread)} not read`] : [])].join(' · ');
  const off = pastWords(past);
  return (
    <section aria-label="Movers strip" data-movers className="terminal-panel min-w-0 overflow-hidden rounded-panel [container-type:inline-size]">
      <div className="flex min-h-[44px] items-center gap-[8px] pl-[16px] pr-[4px] pt-[4px] max-[359px]:pb-[4px] [@container_(min-width:640px)]:pb-[8px] [@container_(min-width:640px)]:pt-[12px]">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap gap-x-[6px] text-small leading-[16px] text-ink-2 [@container_(min-width:640px)]:text-sub">
            <h2 className="font-semibold">Movers strip</h2>
            <p>{day}</p>
          </div>
          {/* A narrow phone may need two lines: each count stays with its own word. */}
          <div className="flex flex-wrap items-baseline gap-x-[8px]">
            <p className="text-body font-[650] leading-[20px] text-ink [@container_(min-width:640px)]:mt-[4px] [@container_(min-width:640px)]:text-figure [@container_(min-width:640px)]:leading-[40px]">{`${up}\u00a0up\u00a0· ${down}\u00a0down`}</p>
            {/* The source is never only behind the press. A wide card has its full line below. */}
            <p className="text-small leading-[16px] text-ink-3 [@container_(min-width:640px)]:hidden">Yahoo</p>
          </div>
        </div>
        <button type="button" aria-expanded={open} aria-controls={more} aria-label="More about the Movers strip" onClick={() => setOpen(!open)} className="grid h-[44px] w-[44px] shrink-0 place-items-center rounded-control text-ink-3 [@container_(min-width:640px)]:hidden">
          <ChevronDown aria-hidden size={16} className={`transition-transform ${open ? 'rotate-180' : ''}`} />
        </button>
      </div>
      {/* On a phone the dots stand in 42px however tall the tallest column is: they sit closer, and none is left out.
          The smallest phones have no room for them above the list or chart below, so there they wait for the press too. */}
      <div className={`px-[24px] ${open ? '' : 'max-[359px]:hidden'} [--dot:min(5px,var(--pitch))] [--pitch:min(5.2px,calc(42px/var(--rows)))] [@container_(min-width:640px)]:[--dot:8px] [@container_(min-width:640px)]:[--pitch:9px]`} style={{ '--rows': tallest + 1 } as CSSProperties}>
        <div
          role="img"
          aria-label={`${up} names rose, ${down} fell${flat ? ` and ${flat} did not move` : ''}. The middle move was ${formatMove(middle)}.`}
          className={`relative mx-auto max-w-[640px] ${open ? 'pb-[46px] pt-[34px]' : 'pb-[20px] pt-[6px]'} [@container_(min-width:640px)]:pb-[46px] [@container_(min-width:640px)]:pt-[34px]`}
        >
          <div className="relative h-[42px] border-b border-line-strong [@container_(min-width:640px)]:h-[calc(var(--pitch)*max(10,var(--rows)))]">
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
            <div hidden={!open} className={AWIDE}>{labels.map(({ symbol, left, up: place, row, from }) => (
              <span key={symbol}>
                <span className="absolute border-l border-blue-info" style={{ left: `${left}%`, top: row ? -4 : -18, bottom: `calc(var(--pitch) * ${place + 1} + 2px)` }} />
                <span data-own-label={symbol} className={`absolute whitespace-nowrap text-small font-semibold leading-[14px] text-ink ${FROM[from]} ${row ? '-top-[18px]' : '-top-[32px]'}`} style={{ left: `${left}%` }}>{symbol}</span>
              </span>
            ))}</div>
            {[-1, -0.5, 0, 0.5, 1].map((share) => (
              <span key={share} className="absolute top-full mt-[4px] -translate-x-1/2 whitespace-nowrap text-small tabular-nums leading-[14px] text-ink-3" style={{ left: `${50 + share * 50}%` }}>
                {share === 0 ? '0' : `${share > 0 ? '+' : '-'}${Math.abs(share) * end}%`}
              </span>
            ))}
            <div hidden={!open} className={AWIDE}>
              <span className="absolute top-full mt-[20px] h-0 w-0 -translate-x-1/2 border-x-4 border-b-[6px] border-x-transparent border-b-ink" style={{ left: `${middleAt}%` }} />
              <span data-middle className={`absolute top-full mt-[28px] whitespace-nowrap text-small leading-[14px] text-ink ${lean(middleAt)}`} style={{ left: `${middleAt}%` }}>{`Median ${formatMove(middle)}`}</span>
            </div>
          </div>
        </div>
      </div>
      <div id={more} hidden={!open} className={AWIDE}>
        <Own mine={mine} waits={waits} />
        {off ? <p className="px-[16px] pb-[8px] text-sub text-ink-2">{off}</p> : null}
        <p className="px-[16px] pb-[8px] text-sub text-ink-2">{`Each dot is one of the ${total} names Lyra scans, placed by its day's move.${aside ? ` ${aside}.` : ''}`}</p>
        <p className="px-[16px] pb-[12px] text-small text-ink-3">{source}</p>
      </div>
    </section>
  );
}
