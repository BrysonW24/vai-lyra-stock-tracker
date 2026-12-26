/**
 * Pictures of holdings falling together, as portfolio-move-together-v3.html draws them: a dot a name, the fell grid
 * (days across, holdings down, one square each), the fall pair (two columns hanging from nought) and one day's hours.
 * The words and the scales come from `@/lib/together-card`.
 *
 * Red here says a fall and never says it alone: a name that fell is filled and one that did not is hollow, and every
 * picture has its figures in words beside it.
 */
import type { MouseEvent } from 'react';
import { moveWords, shortDay, sizeWords, type DaySession, type WorstDay } from '@/lib/together-card';

const HOLLOW = 'shadow-[inset_0_0_0_1.5px_rgb(var(--lyra-ink-3-rgb))]';
/** More dots than this would not fit beside their words, and nobody counts them: the words are left alone. */
const DOTS = 12;

/** How many of the names fell: filled for each that did. Silent, as the words beside it say the same. */
export function FellDots({ fell, of }: { fell: number; of: number }) {
  if (of > DOTS) return null;
  return (
    <span aria-hidden data-fell-dots className="inline-flex shrink-0 gap-[3px]">
      {Array.from({ length: of }, (_, at) => (
        <span key={at} data-dot={at < fell ? 'fell' : 'not'} className={`h-[10px] w-[10px] rounded-full ${at < fell ? 'bg-negative' : HOLLOW}`} />
      ))}
    </span>
  );
}

/** A square as deep as this is drawn at full strength. */
const FULL = 5;
const strength = (pct: number) => (0.3 + 0.7 * Math.min(1, Math.abs(pct) / FULL)).toFixed(2);
/** The deepest day's bar, with room under it for its figure. */
const DEEPEST = 64;
/** A small phone's room for the days, and for one day's words: whether two of them would run into each other. */
const ACROSS = 197;
const HALF_LABEL = 22;

/**
 * The worst days across in date order, the holdings down. The first row is the money counted, hanging from nought, and
 * a square a name under it. Pressing anywhere opens the nearest day; the row under the picture lists the same days for
 * a keyboard or a screen reader, which hears each square ("NVDA, 14 Jul, fell 5.0%").
 */
export function FellGrid({ days, names, deepest, onDay }: { days: WorstDay[]; names: string[]; deepest: number; onDay: (day: string) => void }) {
  if (days.length === 0) return null;
  const most = Math.max(...days.map(({ pct }) => Math.abs(pct)));
  const step = ACROSS / days.length;
  const middle = (at: number) => at * step + step / 2;
  const last = days.length - 1;
  /** The deepest day is always named. The first and last are when there is room beside it. */
  const named = (at: number) => at === deepest || (at === 0 && middle(deepest) > HALF_LABEL * 3) || (at === last && at !== 0 && ACROSS - middle(deepest) > HALF_LABEL * 3);
  const place = (at: number) => (at === 0 && last > 0 ? 'left-0' : at === last && last > 0 ? 'right-0' : 'left-1/2 -translate-x-1/2');
  function press(event: MouseEvent<HTMLButtonElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    const at = Math.floor(((event.clientX - box.left) / box.width) * days.length);
    onDay(days[Math.min(last, Math.max(0, at || 0))]!.day);
  }
  return (
    <div className="relative" data-fell-grid>
      <div className="grid items-center gap-[3px]" style={{ gridTemplateColumns: `57px repeat(${days.length}, minmax(0, 1fr))` }}>
        <span className="self-start text-small font-semibold text-ink">You</span>
        {days.map(({ day, pct }, at) => (
          <span key={day} role="img" aria-label={`You, ${shortDay(day)}, fell ${sizeWords(pct)}`} className="relative block h-[88px] border-t border-line-strong">
            <span data-bar className="block min-h-[2px] rounded-b-[4px] bg-negative" style={{ height: `${((Math.abs(pct) / most) * DEEPEST).toFixed(1)}px` }} />
            {at === deepest ? <span aria-hidden data-deepest className="absolute left-1/2 top-[66px] -translate-x-1/2 whitespace-nowrap text-small font-semibold tabular-nums text-ink">{moveWords(pct)}</span> : null}
          </span>
        ))}
        {names.map((symbol) => (
          <FellRow key={symbol} symbol={symbol} days={days} />
        ))}
        <span />
        {days.map(({ day }, at) => (
          <span key={day} aria-hidden className="relative block h-[18px]">
            {named(at) ? <span data-day-name className={`absolute top-[2px] whitespace-nowrap text-small ${place(at)} ${at === deepest ? 'font-semibold text-ink' : 'text-ink-3'}`}>{shortDay(day)}</span> : null}
          </span>
        ))}
      </div>
      {/* One press area over the days, so no square has to be 44 wide. The row under the picture is the way in without a pointer. */}
      <button type="button" aria-hidden tabIndex={-1} data-grid-press onClick={press} className="absolute inset-y-0 left-[60px] right-0 cursor-pointer" />
    </div>
  );
}

function FellRow({ symbol, days }: { symbol: string; days: WorstDay[] }) {
  return (
    <>
      <span data-grid-name title={symbol} className="truncate text-small font-semibold text-ink-2">{symbol}</span>
      {days.map(({ day, moves }) => {
        const pct = moves.find((move) => move.symbol === symbol)?.pct ?? 0;
        const fell = pct < 0;
        return (
          <span
            key={day}
            role="img"
            aria-label={`${symbol}, ${shortDay(day)}, ${fell ? `fell ${sizeWords(pct)}` : 'did not fall'}`}
            data-square={fell ? 'fell' : 'not'}
            className={`block h-[26px] rounded-[4px] ${fell ? 'bg-negative' : HOLLOW}`}
            style={fell ? { opacity: strength(pct) } : undefined}
          />
        );
      })}
    </>
  );
}

/** What the squares, or the two columns, stand for. */
export function SquareKeys({ keys, label }: { keys: Array<{ says: string; look: 'not' | 'fell' | 'further' }>; label: string }) {
  return (
    <ul aria-label={label} className="flex flex-wrap gap-x-[12px] gap-y-[4px] text-small text-ink-2">
      {keys.map(({ says, look }) => (
        <li key={says} className="inline-flex min-h-[24px] items-center gap-[6px]">
          <span aria-hidden className={`h-[14px] w-[14px] shrink-0 rounded-[4px] ${look === 'not' ? HOLLOW : 'bg-negative'} ${look === 'fell' ? 'opacity-[.38]' : ''}`} />
          {says}
        </li>
      ))}
    </ul>
  );
}

export interface FallPairFigures {
  name: string;
  /** Below 0. */
  index: number;
  /** What the holdings did. Null when too little of them had prices then. */
  own: number | null;
}

/** Where each pair stands, in percent of the picture: two apart at its ends, or one with room for the limit's name beside it. */
const PLACES = { 1: [11], 2: [5, 69] } as const;
const WIDE = 12;
const GAP = 2;

/** The S&P 500's fall and what the same days did to today's holdings, side by side, hanging from nought on one scale. */
export function FallPair({ falls, marks, bottom, limitPct, label }: { falls: FallPairFigures[]; marks: number[]; bottom: number; limitPct: number | null; label: string }) {
  const places = PLACES[falls.length === 1 ? 1 : 2];
  const down = (depth: number) => `${((Math.abs(depth) / bottom) * 100).toFixed(2)}%`;
  const figure = (pct: number) => moveWords(pct).replace('%', '');
  return (
    <div className="pb-[24px] pr-[36px] pt-[24px]" data-fall-pair>
      <div role="img" aria-label={label} className="relative h-[176px]">
        {[0, ...marks].map((mark) => (
          <span key={mark} aria-hidden>
            <span className="absolute inset-x-0 border-t border-line" style={{ top: down(mark) }} />
            <span className="absolute left-full -translate-y-1/2 whitespace-nowrap pl-[8px] text-small tabular-nums text-ink-3" style={{ top: down(mark) }}>{mark === 0 ? '0%' : `-${mark}%`}</span>
          </span>
        ))}
        {limitPct !== null ? <span aria-hidden data-line="limit" className="absolute inset-x-0 border-t-[1.5px] border-dashed border-ink-3" style={{ top: down(limitPct) }} /> : null}
        {falls.map(({ name, index, own }, at) => {
          const left = places[at] ?? 0;
          return (
            <span key={name} aria-hidden>
              <span data-column="index" className="absolute top-0 border-x-[1.5px] border-b-[1.5px] border-ink-3 bg-panel" style={{ left: `${left}%`, width: `${WIDE}%`, height: down(index) }} />
              {own !== null && own < 0 ? <span data-column="own" className="absolute top-0 bg-negative" style={{ left: `${left + WIDE + GAP}%`, width: `${WIDE}%`, height: down(own) }} /> : null}
              <span className="absolute bottom-full mb-[8px] whitespace-nowrap text-small tabular-nums text-ink-3" style={{ right: `${100 - left - WIDE}%` }}>{figure(index)}</span>
              {own !== null ? <span className="absolute bottom-full mb-[8px] whitespace-nowrap text-small font-semibold tabular-nums text-ink" style={{ left: `${left + WIDE + GAP}%` }}>{figure(own)}</span> : null}
              <span className="absolute top-full mt-[6px] -translate-x-1/2 whitespace-nowrap text-small text-ink-2" style={{ left: `${left + WIDE + GAP / 2}%` }}>{name}</span>
            </span>
          );
        })}
        {limitPct !== null ? <span aria-hidden data-limit-name className="absolute -translate-x-1/2 -translate-y-1/2 whitespace-nowrap bg-panel px-[4px] text-small text-ink-2" style={{ left: falls.length === 1 ? '72%' : '50%', top: down(limitPct) }}>Your limit</span> : null}
      </div>
    </div>
  );
}

/** When each market was open in one day, on one line of Sydney time. */
export function DayHours({ sessions }: { sessions: DaySession[] }) {
  return (
    <ul aria-label="One day, Sydney time" className="grid gap-[12px]" data-day-hours>
      {sessions.map(({ name, closed, left, width }) => (
        <li key={name} className="grid gap-[6px]">
          <span className="flex flex-wrap items-baseline justify-between gap-x-[8px] text-sub text-ink-2">
            {name} <b className="font-semibold text-ink">{closed}</b>
          </span>
          <span aria-hidden className="relative block h-[8px] rounded-full bg-track">
            <span className="absolute inset-y-0 min-w-[4px] rounded-full bg-series-1" style={{ left: `${left.toFixed(1)}%`, width: `${width.toFixed(1)}%` }} />
          </span>
        </li>
      ))}
    </ul>
  );
}
