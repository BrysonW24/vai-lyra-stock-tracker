/**
 * Kit pictures for visual standard v3 (the founder, 24 Dec 2026: "all owned stocks and like a S&P avg. and
 * each with it's own colour"), as portfolio-v3.html and home-v3.html draw them: several named lines against
 * a dashed index, the legend that names them, bars that run up and down from one line, and a bar split into
 * named parts. Kept apart from ScreenKitCards.tsx so these can land on their own.
 *
 * Colour stands for a NAME here, never for good or bad: a holding takes one series colour and keeps it on
 * every picture. The colour never carries the name alone, so each piece prints the name beside its colour.
 *
 * Home's pictures (home-v3.html) are here too: the small line in a row and a market tile, yours against the
 * index with the space between washed, and the theme map. Those use green and red, because there the
 * colour does say a rise or a fall, and every one prints its figure beside the colour.
 *
 * Portfolio's pictures (portfolio-v3.html) close the file: marks on your line with the label a touch opens,
 * a tile a holding, dates along a line, and a dot a check.
 */
import { Fragment, useId, type CSSProperties, type MouseEvent } from 'react';
import Link from 'next/link';
import { SKELETON } from '@/components/phone/Figure';
import { loadsAhead } from '@/components/kitLink';
import { LogoTile } from '@/components/LogoTile';
import { lineEnds } from '@/lib/local-day';

/** Which series colour a named thing takes: 0 to 7 in the kit's fixed order, or the grey of "Other". */
export type SeriesSlot = number | 'other';

const SERIES = [
  { bg: 'bg-series-1', stroke: 'stroke-series-1' },
  { bg: 'bg-series-2', stroke: 'stroke-series-2' },
  { bg: 'bg-series-3', stroke: 'stroke-series-3' },
  { bg: 'bg-series-4', stroke: 'stroke-series-4' },
  { bg: 'bg-series-5', stroke: 'stroke-series-5' },
  { bg: 'bg-series-6', stroke: 'stroke-series-6' },
  { bg: 'bg-series-7', stroke: 'stroke-series-7' },
  { bg: 'bg-series-8', stroke: 'stroke-series-8' },
] as const;
const OTHER = { bg: 'bg-ink-3', stroke: 'stroke-ink-3' } as const;

const look = (slot: SeriesSlot) => (typeof slot === 'number' && Number.isInteger(slot) && slot >= 0 && slot < SERIES.length ? SERIES[slot]! : OTHER);

/**
 * One colour a name, from the whole list in an order that does not change from screen to screen (the order
 * the holdings were added, say). The first `limit` names take the series colours in the kit's order and the
 * rest are "Other": a colour is never made up for a ninth name, and never used twice. Build the map once from
 * every holding and hand its slots to each picture, so a picture that leaves a name out does not recolour
 * the names it keeps.
 */
export function seriesSlots(names: string[], limit = 6): Map<string, SeriesSlot> {
  const room = Math.max(0, Math.min(SERIES.length, Math.floor(limit)));
  const slots = new Map<string, SeriesSlot>();
  for (const name of names) {
    if (slots.has(name)) continue;
    slots.set(name, slots.size < room ? slots.size : 'other');
  }
  return slots;
}

/** One line of a `LinesChart`: its figures along the shared days, null where it has none yet. */
export type ChartLine = { name: string; points: Array<number | null>; slot: SeriesSlot };

/** One mark on a line of a `LinesChart`: the line's `name`, the mark's place in the shared days, and what it stands for. */
export type LinePin = { name: string; at: number; kind: PinKind };

const STEPS = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000];

/**
 * The scale every line shares: round gridlines that always include nought, top first, and the two ends of the
 * plot. A figure a little past the last gridline (under 15% of a step) stretches the plot to itself, so a line
 * that ends at +41% does not buy an empty band up to +60%; further past, the next gridline is drawn.
 */
export function scaleFor(low: number, high: number): { marks: number[]; top: number; bottom: number } {
  const floor = Math.min(low, 0);
  const ceiling = Math.max(high, 0);
  const span = ceiling - floor || 1;
  const step = STEPS.find((size) => span / size <= 4) ?? 10 ** Math.ceil(Math.log10(span / 4));
  const tidy = (value: number) => Math.round(value * 1000) / 1000;
  const lastUp = tidy(Math.floor(ceiling / step + 1e-9) * step);
  const lastDown = tidy(Math.ceil(floor / step - 1e-9) * step);
  const close = step * 0.15;
  const firstMark = ceiling - lastUp <= close ? lastUp : tidy(lastUp + step);
  const lastMark = lastDown - floor <= close ? lastDown : tidy(lastDown - step);
  const marks: number[] = [];
  for (let value = firstMark; value >= lastMark - step / 2; value = tidy(value - step)) marks.push(value);
  return { marks, top: Math.max(firstMark, ceiling), bottom: Math.min(lastMark, floor) };
}

/**
 * The days along the foot of a chart, each at its own place in the period. Under 400 wide "Dec 2025" and the
 * "Apr 2026" after it met, or all but met in a wider font, so there a year goes under its month, in the room the chart
 * already keeps below it.
 */
export function FootDays({ days }: { days: string[] }) {
  return days.map((day, position) => {
    const at = days.length > 1 ? (position / (days.length - 1)) * 100 : 0;
    const lean = at === 0 ? '' : at === 100 ? '-translate-x-full text-right' : '-translate-x-1/2 text-center';
    const [, month, year] = /^(\D+) (\d{4})$/.exec(day) ?? [];
    return (
      <span key={`${day}-${position}`} data-foot-day aria-hidden className={`absolute top-full mt-[6px] whitespace-nowrap text-small text-ink-3 max-[399px]:mt-[3px] max-[399px]:leading-[12px] ${lean}`} style={{ left: `${at}%` }}>
        {year ? <>{month} <span className="max-[399px]:block">{year}</span></> : day}
      </span>
    );
  });
}

const signedPercent = (value: number) => `${value > 0 ? '+' : ''}${value}%`;
const finite = (value: number | null | undefined): value is number => typeof value === 'number' && Number.isFinite(value);

/**
 * Several named lines on one scale, as portfolio-v3.html draws each holding against the index: 176px high,
 * 2px lines in the series colours with a dot where each ends, the index dashed in grey underneath, round
 * gridlines with their figures down the right edge and the days along the foot. Every line is a change from
 * the period's start (percent by default), so one scale serves them all: never a second axis.
 *
 * A line draws from its first figure, so a share bought part-way starts part-way along. Every list ends on
 * the same last day: a list shorter than the longest is taken to have started later, and is drawn up against
 * the right edge, never from the left. The chart names no
 * line itself: put `ChartKeys` under it. `label` is what a screen reader hears, in words the caller builds
 * from the same figures ("Four holdings over six months against the S&P 500: NVDA up 38%, ..."). It brings
 * its own room for the figures (48px right, 24px under) and no padding. Nothing draws until one line has two
 * figures.
 *
 * `pins` are marks on the lines, each on the named line at its place in the list of days: a buy mark where a
 * holding's line starts. The shapes are the ones `AgainstIndexChart` draws, named under the chart by
 * `PinKeys`. They are silent, so `label` says them. A mark on a line that is not drawn, or on a day that line
 * has no figure for, is left out.
 */
export function LinesChart({
  lines,
  index,
  days = [],
  label,
  format = signedPercent,
  pins = [],
}: {
  lines: ChartLine[];
  index?: Array<number | null> | null;
  days?: string[];
  label: string;
  format?: (value: number) => string;
  pins?: LinePin[];
}) {
  const kept = lines.filter((line) => line.points.filter(finite).length >= 2);
  if (kept.length === 0) return null;
  const given = index && index.filter(finite).length >= 2 ? index : null;
  const length = Math.max(...kept.map((line) => line.points.length), given?.length ?? 0);
  // Every list ends on the last day, so a shorter one is moved up against the right edge.
  const toEnd = (points: Array<number | null>) => (points.length < length ? [...Array<null>(length - points.length).fill(null), ...points] : points);
  const drawn = kept.map((line) => ({ ...line, points: toEnd(line.points) }));
  const reference = given ? toEnd(given) : null;
  const every = [...drawn.flatMap((line) => line.points), ...(reference ?? [])].filter(finite);
  const { marks, top, bottom } = scaleFor(Math.min(...every), Math.max(...every));
  const x = (position: number) => (length > 1 ? (position / (length - 1)) * 100 : 0);
  const y = (value: number) => ((top - value) / (top - bottom || 1)) * 100;
  const path = (points: Array<number | null>) => {
    let open = false;
    return points
      .map((value, position) => {
        if (!finite(value)) {
          open = false;
          return '';
        }
        const move = open ? 'L' : 'M';
        open = true;
        return `${move}${x(position).toFixed(1)} ${y(value).toFixed(1)}`;
      })
      .filter(Boolean)
      .join(' ');
  };
  const end = (points: Array<number | null>) => {
    for (let position = points.length - 1; position >= 0; position -= 1) {
      const value = points[position];
      if (finite(value)) return { left: `${x(position).toFixed(1)}%`, top: `${y(value).toFixed(1)}%` };
    }
    return null;
  };
  return (
    <div className="pb-[24px] pr-[48px]">
      <div className="relative h-[176px]">
        <svg role="img" aria-label={label} viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible">
          {marks.map((mark) => (
            <line key={mark} x1="0" x2="100" y1={y(mark).toFixed(1)} y2={y(mark).toFixed(1)} className="stroke-line" strokeWidth={1} vectorEffect="non-scaling-stroke" />
          ))}
          {reference ? (
            <path data-line="index" d={path(reference)} fill="none" className="stroke-ink-3" strokeWidth={1.5} strokeDasharray="6 4" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
          ) : null}
          {drawn.map((line) => (
            <path key={line.name} data-line={line.name} d={path(line.points)} fill="none" className={look(line.slot).stroke} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
          ))}
        </svg>
        {drawn.map((line) => {
          const at = end(line.points);
          return at ? <span key={line.name} aria-hidden className={`absolute h-[12px] w-[12px] -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-panel ${look(line.slot).bg}`} style={at} /> : null;
        })}
        {pins.map((pin, place) => {
          const value = drawn.find((line) => line.name === pin.name)?.points[pin.at];
          if (!finite(value)) return null;
          return (
            <span key={`${pin.name}-${pin.kind}-${place}`} aria-hidden data-pin={pin.kind} data-pin-on={pin.name} className="absolute -translate-x-1/2 -translate-y-1/2" style={{ left: `${x(pin.at).toFixed(1)}%`, top: `${y(value).toFixed(1)}%` }}>
              <PinShape kind={pin.kind} />
            </span>
          );
        })}
        {marks.map((mark) => (
          <span key={mark} aria-hidden className="absolute left-full -translate-y-1/2 whitespace-nowrap pl-[10px] text-small tabular-nums text-ink-3" style={{ top: `${y(mark).toFixed(1)}%` }}>
            {format(mark)}
          </span>
        ))}
        <FootDays days={days} />
      </div>
    </div>
  );
}

/**
 * One name in a chart's legend. `slot="index"` is the dashed index and `slot="own"` your own ink line in
 * `AgainstIndexChart` ("You +18.4%"); `value` is its figure, sign included ("+38%"). `slot="number"` is a
 * numbered dot and what it stands for ("Its row under What is new"): pass a `number` that is on the line.
 */
export type ChartKey = { name: string; value?: string } & ({ slot: SeriesSlot | 'index' | 'own' } | { slot: 'number'; number: number });

/**
 * The legend under a chart, as the renders' `.keys` draw it: a dot in the line's colour (ink for your own
 * line, a short dashed line for the index), the name in bold ink and its figure beside it, 12px, wrapping where it must. The words stay
 * in ink: the dot carries the colour. `label` names the list for a screen reader ("Holdings in the chart").
 */
export function ChartKeys({ keys, label }: { keys: ChartKey[]; label: string }) {
  if (keys.length === 0) return null;
  return (
    <ul aria-label={label} className="flex flex-wrap gap-x-[12px] gap-y-[4px] text-small text-ink-2">
      {keys.map((key) => {
        const { name, value, slot } = key;
        return (
        <li key={name} className="inline-flex min-h-[24px] items-center gap-[6px]">
          {key.slot === 'number' ? (
            <NumberDot number={key.number} />
          ) : slot === 'index' ? (
            <span aria-hidden className="w-[16px] shrink-0 border-t-2 border-dashed border-ink-3" />
          ) : (
            <span aria-hidden className={`h-[10px] w-[10px] shrink-0 rounded-full ${key.slot === 'own' ? 'bg-ink' : look(key.slot as SeriesSlot).bg}`} />
          )}
          <span className={slot === 'index' || slot === 'number' ? undefined : 'font-semibold text-ink'}>{name}</span>
          {value ? <span className="tabular-nums">{value}</span> : null}
        </li>
        );
      })}
    </ul>
  );
}

/**
 * One bar of `MoveBars`: `value` sets its side and length, `text` is the figure as printed ("+A$410", "-1.4%").
 * `plain` draws the bar and its figure in grey, for a figure that prints as nought or cannot be vouched for.
 */
export type MoveBar = { name: string; value: number; text: string; slot?: SeriesSlot; plain?: boolean };

/**
 * Bars that run up and down from one line, as the renders draw "What moved your portfolio today" and "Biggest
 * moves": one row a name, a rise to the right in green and a fall to the left in red, the figure at the end
 * of the row in the same green or red. Every bar is on one scale, so every row shares one set of columns,
 * with room for the longest figure. The line sits where the largest fall and the largest rise leave it, so
 * a day with small falls does not waste half the width. A `slot` puts the
 * name's own colour dot before it. The caller orders the rows and formats each figure. `label` names the
 * list for a screen reader. The name has 84px, enough for a symbol: pass the symbol, not the company. A
 * longer name is cut with its full words kept for a pointer and a screen reader. `words` gives it 96px, for
 * short names made of words ("China debt").
 */
export function MoveBars({ rows, label, words = false }: { rows: MoveBar[]; label: string; words?: boolean }) {
  const shown = rows.filter((row) => Number.isFinite(row.value));
  if (shown.length === 0) return null;
  const rise = Math.max(0, ...shown.map((row) => row.value));
  const fall = Math.max(0, ...shown.map((row) => -row.value));
  const span = rise + fall;
  const nought = span > 0 ? (fall / span) * 100 : 0;
  return (
    <ul aria-label={label} className={`grid gap-x-[8px] gap-y-[4px] text-sub ${words ? 'grid-cols-[96px_minmax(0,1fr)_minmax(64px,auto)]' : 'grid-cols-[84px_minmax(0,1fr)_minmax(64px,auto)]'}`}>
      {shown.map(({ name, value, text, slot, plain }) => {
        const width = span > 0 ? (Math.abs(value) / span) * 100 : 0;
        const tone = plain ? 'text-ink' : value > 0 ? 'text-positive' : value < 0 ? 'text-negative-soft' : 'text-ink';
        return (
          <li key={name} className="col-span-full grid min-h-[28px] grid-cols-subgrid items-center">
            <span className="inline-flex min-w-0 items-center gap-[6px] font-semibold text-ink">
              {slot === undefined ? null : <span aria-hidden className={`h-[10px] w-[10px] shrink-0 rounded-full ${look(slot).bg}`} />}
              <span className="truncate" title={name}>{name}</span>
            </span>
            <span aria-hidden className="relative block h-[12px]">
              <span className="absolute bottom-[-6px] top-[-6px] w-px bg-line-strong" style={{ left: `${nought}%` }} />
              {value > 0 ? <span data-bar={plain ? 'plain' : 'up'} className={`absolute inset-y-0 min-w-[2px] rounded-r-[4px] ${plain ? 'bg-ink-3' : 'bg-positive'}`} style={{ left: `${nought}%`, width: `${width}%` }} /> : null}
              {value < 0 ? <span data-bar={plain ? 'plain' : 'down'} className={`absolute inset-y-0 min-w-[2px] rounded-l-[4px] ${plain ? 'bg-ink-3' : 'bg-negative'}`} style={{ right: `${100 - nought}%`, width: `${width}%` }} /> : null}
            </span>
            <span className={`text-right font-semibold tabular-nums ${tone}`}>{text}</span>
          </li>
        );
      })}
    </ul>
  );
}

/** One part of a `SplitBar`. `tone` is its series colour, `'positive'` for a part that passed, `'ink'` for a plain dark one, or `'off'` for a hollow one. */
export type SplitPart = { name: string; share: number; tone: SeriesSlot | 'positive' | 'ink' | 'off' };

const SPLIT = {
  thin: 'flex h-[8px] gap-[2px] overflow-hidden rounded-full',
  tall: 'flex h-[32px] gap-[2px] overflow-hidden rounded-control',
  upright: 'flex h-full w-[72px] shrink-0 flex-col gap-[2px] overflow-hidden rounded-control',
} as const;

/**
 * One bar split into named parts, as the renders draw a book by holding (each part its holding's colour, as
 * wide as its share) and a company's health checks (a filled green part for a pass, a hollow one for a check
 * that did not pass: it differs by shape, never by red, the founder, 24 Dec 2026). 8px high, 2px between
 * parts. The bar names nothing itself, so the rows under it carry the names and figures; `label` says the
 * same to a screen reader ("NVDA 34%, BHP.AX 27%, ..." or "Passes 4 of 5 checks"). A part with no share is
 * left out. `size` is for a card whose picture is the bar itself (portfolio-move-together-v3.html): `tall` is 32px
 * high, and `upright` stacks the parts top to bottom, 72px wide. It fills its parent, so the screen gives it a height.
 */
export function SplitBar({ parts, label, size = 'thin' }: { parts: SplitPart[]; label: string; size?: keyof typeof SPLIT }) {
  const shown = parts.filter((part) => Number.isFinite(part.share) && part.share > 0);
  if (shown.length === 0) return null;
  return (
    <div role="img" aria-label={label} className={SPLIT[size]}>
      {shown.map(({ name, share, tone }) => {
        const fill = tone === 'off' ? 'border-2 border-line-strong' : tone === 'positive' ? 'bg-positive' : tone === 'ink' ? 'bg-ink-2' : look(tone).bg;
        return <span key={name} data-part={name} className={`block ${size === 'upright' ? 'min-h-[2px]' : 'min-w-[2px]'} basis-0 ${fill}`} style={{ flexGrow: share }} />;
      })}
    </div>
  );
}

export const pathOf = (points: Array<number | null>, x: (position: number) => number, y: (value: number) => number) => {
  let open = false;
  return points
    .map((value, position) => {
      if (!finite(value)) {
        open = false;
        return '';
      }
      const move = open ? 'L' : 'M';
      open = true;
      return `${move}${x(position).toFixed(1)} ${y(value).toFixed(1)}`;
    })
    .filter(Boolean)
    .join(' ');
};

/** The two ends every small line in one card is drawn between, in percent from where each began. */
export type LineRange = { low: number; high: number };

/** A line of prices as percent changes from its first price, which is what lines on one scale are drawn from. */
export function percentFromStart(prices: Array<number | null>): Array<number | null> {
  const first = prices.find((price) => finite(price) && price > 0);
  return prices.map((price) => (finite(first) && finite(price) ? (price / first - 1) * 100 : null));
}

/**
 * One scale for the small lines of a card (the founder's yes, 25 Dec 2026), so a line that went twice as far is
 * drawn twice as tall. Drawn each to its own height, +2% and +20% are the same shape. Every line is percent changes
 * from its own start (`percentFromStart`), so 0% is the dashed line and sits at one height in them all. The ends are
 * round figures: print them once in the card (`lineRangeWords`). Null under two lines, where there is nothing to compare.
 */
export function oneScale(lines: Array<Array<number | null> | undefined>): LineRange | null {
  const drawn = lines.map((line) => (line ?? []).filter(finite)).filter((line) => line.length > 1);
  if (drawn.length < 2) return null;
  // Folded, not spread: five years of closes for every holding can be more arguments than a browser takes.
  const low = drawn.flat().reduce((least, value) => Math.min(least, value), 0);
  const high = drawn.flat().reduce((most, value) => Math.max(most, value), 0);
  if (low === high) return null;
  const step = STEPS.find((size) => (high - low) / size <= 4) ?? 10 ** Math.ceil(Math.log10((high - low) / 4));
  // Adding nought turns the -0 that rounding up leaves into 0.
  return { low: Math.floor(low / step + 1e-9) * step + 0, high: Math.ceil(high / step - 1e-9) * step + 0 };
}

/** "-10% to +30%": the ends of the scale the small lines share. */
export const lineRangeWords = ({ low, high }: LineRange) => `${signedPercent(low)} to ${signedPercent(high)}`;

/**
 * A small line with no axes and no figures, as home-v3.html draws one in a row beside a price (44 by 24) and
 * under a market tile's words (`wide`: the tile's full width, 36px high). Green when it ends at or above where
 * it began, red when it ends below. A faint dashed line marks the level it started at, so a reader sees the
 * change over the span at a glance (the founder's rule 16, 24 Dec 2026: every chart shows its time). The
 * card names the two days once, in its second line (`lineSpanWords`: "24 Nov to Wed 23 Dec"); where the lines
 * in one card start on different days, each has `LineDays` under it. It says nothing to a screen reader: the figure beside it does. In a row it is dropped under
 * 360px wide, so the price and the move always fit. Fewer than two figures draw nothing. With `slot` the
 * line takes that holding's own colour instead of green or red, for a picture where colour is the name.
 * `card` is the larger line beside a headline figure, as ticker-v3.html draws one by the price: 96 by 48,
 * and 72 wide under 360px, where it stays (the row's small one is dropped there). `start` is the level the
 * dashed line sits at when that is not the first figure: nought for a line of gain since bought, so the
 * line is green above the price paid and red below it. The picture always holds that level. `range` draws the line
 * on the scale its card shares (`oneScale`): `values` are then percent changes, and the dashed line is 0%.
 */
export function Spark({ values, wide = false, card = false, slot, start: from, range }: { values: Array<number | null>; wide?: boolean; card?: boolean; slot?: SeriesSlot; start?: number; range?: LineRange | null }) {
  const points = values.filter(finite);
  if (points.length < 2) return null;
  const start = range ? 0 : from !== undefined && Number.isFinite(from) ? from : points[0]!;
  const low = Math.min(start, ...points, range?.low ?? start);
  const high = Math.max(start, ...points, range?.high ?? start);
  const x = (position: number) => (position / (values.length - 1)) * 100;
  const y = (value: number) => (high === low ? 50 : 4 + ((high - value) / (high - low)) * 92);
  const rose = points[points.length - 1]! >= start;
  return (
    <svg aria-hidden viewBox="0 0 100 100" preserveAspectRatio="none" className={wide ? 'block h-[36px] w-full' : card ? 'h-[48px] w-[96px] shrink-0 max-[359px]:w-[72px]' : 'h-[24px] w-[44px] shrink-0 max-[359px]:hidden'}>
      <line data-start x1="0" x2="100" y1={y(start).toFixed(1)} y2={y(start).toFixed(1)} className="stroke-line-strong" strokeWidth={1} strokeDasharray="3 3" vectorEffect="non-scaling-stroke" />
      <path data-line={slot === undefined ? (rose ? 'up' : 'down') : 'named'} d={pathOf(values, x, y)} fill="none" className={slot === undefined ? (rose ? 'stroke-positive' : 'stroke-negative') : look(slot).stroke} strokeWidth={1.75} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

/**
 * The first and last day of a small line, one at each end under it, 12px and quiet: "9 Feb 2026" and "23 Dec". Pass
 * the days of its first and last figure (YYYY-MM-DD), not the days asked for: a price may start later. On a phone
 * under 360px wide the first day is shorter ("Feb 2026"), so the two stay on one line in a tile; in a larger text
 * size they wrap and are never cut. Days that are not a span draw nothing.
 */
export function LineDays({ from, to }: { from: string; to: string }) {
  const ends = lineEnds(from, to);
  if (!ends) return null;
  return (
    <span data-line-days className="flex flex-wrap justify-between gap-x-[6px] text-small tabular-nums text-ink-3">
      {ends.short === ends.from ? (
        <span>{ends.from}</span>
      ) : (
        <span>
          <span className="max-[359px]:hidden">{ends.from}</span>
          <span className="hidden max-[359px]:inline">{ends.short}</span>
        </span>
      )}
      <span className="sr-only"> to </span>
      <span>{ends.to}</span>
    </span>
  );
}

const MOVE_TEXT = { up: 'text-positive', down: 'text-negative-soft', flat: 'text-ink' } as const;

/**
 * One market in `MarketTiles`. `name` is the region ("Asia"); `sub` names what the figure is, under it
 * ("Nikkei 225"); `move` is the move as printed ("+0.4%"). `values` is its small line over the card's span:
 * leave it out where there is no real series, and the tile draws no line. `href` opens a page; `onOpen`
 * makes the tile a button, and `open` says whether what it opens is showing. `day` is the day the figure is
 * from ("Fri"), at the tile's top right: pass it only where a tile's day is not the one the card's second
 * line says, as regions close on different days. The move's colour says that day; the line's colour says
 * whether the whole span rose or fell, so the two can differ. `said` is what a screen reader hears for a tile that
 * opens something, in place of its words run together: pass it where the place it opens needs saying.
 */
export type MarketTile = {
  name: string;
  sub?: string;
  day?: string;
  move: string;
  tone: keyof typeof MOVE_TEXT;
  values?: Array<number | null>;
  said?: string;
  href?: string;
  onOpen?: () => void;
  open?: boolean;
};

/**
 * Markets side by side, two across, as home-v3.html draws the four regions. Each tile: its region at 14px;
 * under it what the figure is at 12px, with the move at 16px in green or red beside that; then a small line
 * across the tile with its dashed start, where the caller has a real series. A tile with `href` opens that
 * page; one with `onOpen` is a button that opens the rest of its region, which the caller draws. `label`
 * names the list ("Markets"). The card's second line says the span of the lines once.
 */
export function MarketTiles({ tiles, label }: { tiles: MarketTile[]; label: string }) {
  if (tiles.length === 0) return null;
  const tileLook = 'grid w-full min-w-0 content-start gap-[6px] rounded-control border border-line p-[8px] text-left';
  return (
    <ul aria-label={label} className="grid grid-cols-2 gap-[8px]">
      {tiles.map(({ name, sub, day, move, tone, values, said, href, onOpen, open }) => {
        const region = <span className="block truncate text-sub font-semibold text-ink">{name}</span>;
        const inside = (
          <>
            {day ? (
              <span className="flex min-w-0 items-baseline justify-between gap-x-[8px]">
                <span className="min-w-0">{region}</span>
                <span data-tile-day className="shrink-0 text-small text-ink-3">{day}</span>
              </span>
            ) : (
              region
            )}
            <span className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-[8px]">
              {sub ? <span className="min-w-0 truncate text-small text-ink-3">{sub}</span> : null}
              <span className={`text-body font-semibold tabular-nums ${MOVE_TEXT[tone]}`}>{move}</span>
            </span>
            {values ? <Spark values={values} wide /> : null}
          </>
        );
        return (
          <li key={name} className="flex min-w-0">
            {href ? (
              <Link href={href} prefetch={loadsAhead(href)} aria-label={said} className={`${tileLook} transition hover:bg-well`}>
                {inside}
              </Link>
            ) : onOpen ? (
              <button type="button" onClick={onOpen} aria-expanded={open} aria-label={said} className={`${tileLook} transition hover:bg-well`}>
                {inside}
              </button>
            ) : (
              <div className={tileLook}>{inside}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/**
 * The grey shape a chart leaves while its figures load: as tall as the plot (`112` for `AgainstIndexChart`,
 * `176` for `LinesChart`) with the same room under it, so the card does not jump when the chart arrives. It
 * pulses twice and then holds still. It says nothing aloud: the caller's card carries `aria-busy` and one
 * line that says what is loading.
 */
export function ChartOutline({ tall = 112 }: { tall?: 112 | 176 }) {
  return (
    <div aria-hidden className="pb-[24px]">
      <span data-skeleton className={`block ${tall === 176 ? 'h-[176px]' : 'h-[112px]'} ${SKELETON}`} />
    </div>
  );
}

/**
 * The grey shapes `MarketTiles` leaves while it loads: `count` tiles, two across, each a tile's height
 * (`lines={false}` for tiles that will draw no small line). Silent, as `ChartOutline` is.
 */
export function TilesOutline({ count = 4, lines = true }: { count?: number; lines?: boolean }) {
  return (
    <div aria-hidden className="grid grid-cols-2 gap-[8px]">
      {Array.from({ length: Math.max(0, Math.floor(count)) }, (_, position) => (
        <span key={position} data-skeleton className={`block ${lines ? 'h-[108px]' : 'h-[66px]'} ${SKELETON}`} />
      ))}
    </div>
  );
}

/** A numbered dot's press area: 22px either side of the dot (`--at`), or less where it meets a neighbour's (`--from`, `--to`). */
const PRESS_AREA =
  'absolute z-10 -mt-[22px] h-[44px] rounded-control left-[max(calc(var(--at)-22px),var(--from))] right-[max(calc(100%-var(--at)-22px),calc(100%-var(--to)))] focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-focus';

/**
 * Yours against the index, as home-v3.html draws "Your portfolio today": your line in ink, the index dashed
 * in grey, and the space between them washed green wherever you are ahead and red wherever you are behind.
 * Both are changes from the same start on the same days, on one scale with the same gridlines and figures
 * as `LinesChart`, 112px high. Put `ChartKeys` under it. `label` is what a screen reader hears. Nothing draws
 * until your line has two figures; with no index it is your line alone.
 *
 * `pins` are marks on your line, each on the day it happened (portfolio-v3.html: a buy, a sale, a dividend,
 * results day, insider buying). The kind is told by shape, never by colour, and `PinKeys` under the chart
 * names the shapes. With `onPin` each mark is a button 44px across, named by its words; the caller keeps
 * which one is open (`openPin`, its place in the list) and the open one shows its words beside it: over
 * the mark in the lower half of the plot, under it in the top half, never wider than the plot, wrapping
 * where they must. Keep a mark's words short (a title and one line): three lines on a mark at mid height
 * reach past the plot. Without `onPin` the marks are silent shapes, so `label` must say them. Marks
 * closer together than 44px would sit on each other, so the caller thins them first. A pin on a day with
 * no figure is left out.
 *
 * Numbered marks keep the same 44px floor, with no exception (Lyra-comms, 25 Dec 2026): the caller lets marks
 * that would sit closer than 44px on a 320px phone share one number (`numberDots`). As a safeguard, an area
 * stops halfway to the next dot and a press opens the dot whose centre is nearest, so no press is ever taken
 * by the wrong mark. Number a mark only when a row under the chart says the same words at full size. The
 * keyboard reaches the numbered marks in date order.
 */
export function AgainstIndexChart({
  own,
  index,
  days = [],
  label,
  format = signedPercent,
  pins = [],
  openPin = null,
  onPin,
  wash = true,
}: {
  own: Array<number | null>;
  index?: Array<number | null> | null;
  days?: string[];
  label: string;
  format?: (value: number) => string;
  pins?: ChartPin[];
  openPin?: number | null;
  onPin?: (pin: number | null) => void;
  /** `false` leaves the space between the lines bare, on a page that takes neither side (`MoneyPairChart`). */
  wash?: boolean;
}) {
  const id = useId();
  if (own.filter(finite).length < 2) return null;
  const reference = index && index.filter(finite).length >= 2 ? index : null;
  const every = [...own, ...(reference ?? [])].filter(finite);
  const { marks, top, bottom } = scaleFor(Math.min(...every), Math.max(...every));
  const length = Math.max(own.length, reference?.length ?? 0);
  const x = (position: number) => (length > 1 ? (position / (length - 1)) * 100 : 0);
  const y = (value: number) => ((top - value) / (top - bottom || 1)) * 100;
  const both = reference ? own.map((value, position) => ({ position, mine: value, theirs: reference[position] })).filter((day): day is { position: number; mine: number; theirs: number } => finite(day.mine) && finite(day.theirs)) : [];
  const spot = (position: number, value: number) => `${x(position).toFixed(1)} ${y(value).toFixed(1)}`;
  // One wash for each run of days in a row that has both figures: where a day has none the lines break,
  // and the wash breaks with them, so nothing is shaded across a day Lyra holds no figure for.
  const runs: Array<typeof both> = [];
  for (const day of both) {
    const run = runs[runs.length - 1];
    if (run && run[run.length - 1]!.position === day.position - 1) run.push(day);
    else runs.push([day]);
  }
  const between =
    (wash ? runs : [])
      .filter((run) => run.length >= 2)
      .map((run) => `M${run.map((day) => spot(day.position, day.mine)).join(' L')} L${[...run].reverse().map((day) => spot(day.position, day.theirs)).join(' L')} Z`)
      .join(' ') || null;
  const theirLine = both.map((day) => spot(day.position, day.theirs)).join(' L');
  const first = both[0]?.position ?? 0;
  const last = both[both.length - 1]?.position ?? 0;
  let end: { left: string; top: string } | null = null;
  for (let position = own.length - 1; position >= 0 && !end; position -= 1) {
    const value = own[position];
    if (finite(value)) end = { left: `${x(position).toFixed(1)}%`, top: `${y(value).toFixed(1)}%` };
  }
  // Numbered dots in date order, each where it is drawn: the ends of its press area and the nearest one to a press come from these.
  const dots = pins
    .flatMap((pin, place) => (pin.number !== undefined && finite(own[pin.at]) ? [{ place, left: x(pin.at), down: y(own[pin.at] as number) }] : []))
    .sort((a, b) => a.left - b.left);
  const inOrder = pins.map((pin, place) => ({ pin, place }));
  if (dots.length > 0) inOrder.sort((a, b) => a.pin.at - b.pin.at);
  const pressArea = (place: number) => {
    const found = dots.findIndex((dot) => dot.place === place);
    const { left, down } = dots[found]!;
    const before = dots[found - 1];
    const after = dots[found + 1];
    // Halfway to each neighbour, or well past the plot where there is none. PRESS_AREA keeps whichever end is nearer the dot.
    return {
      '--at': `${left.toFixed(2)}%`,
      '--from': before ? `${((before.left + left) / 2).toFixed(2)}%` : '-100%',
      '--to': after ? `${((left + after.left) / 2).toFixed(2)}%` : '200%',
      top: `${down.toFixed(1)}%`,
    } as CSSProperties;
  };
  /** The dot nearest a press. A keyboard or a screen reader presses with no point on the screen, so it opens its own. */
  const nearest = (event: MouseEvent<HTMLButtonElement>, place: number) => {
    // The button sits in the plot itself, so the plot is its parent.
    const box = event.currentTarget.parentElement?.getBoundingClientRect();
    if (event.detail === 0 || !box || box.width === 0) return place;
    const away = (dot: (typeof dots)[number]) => Math.hypot(event.clientX - box.left - (dot.left / 100) * box.width, event.clientY - box.top - (dot.down / 100) * box.height);
    return dots.reduce((best, dot) => (away(dot) < away(best) ? dot : best)).place;
  };
  return (
    <div className="pb-[24px] pr-[48px]">
      <div className="relative h-[112px]">
        <svg role="img" aria-label={label} viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible">
          {between ? (
            <defs>
              <clipPath id={`${id}-ahead`}>
                <path d={`M${theirLine} L${x(last).toFixed(1)} -1000 L${x(first).toFixed(1)} -1000 Z`} />
              </clipPath>
              <clipPath id={`${id}-behind`}>
                <path d={`M${theirLine} L${x(last).toFixed(1)} 1000 L${x(first).toFixed(1)} 1000 Z`} />
              </clipPath>
            </defs>
          ) : null}
          {marks.map((mark) => (
            <line key={mark} x1="0" x2="100" y1={y(mark).toFixed(1)} y2={y(mark).toFixed(1)} className="stroke-line" strokeWidth={1} vectorEffect="non-scaling-stroke" />
          ))}
          {between ? (
            <>
              <path data-wash="ahead" d={between} clipPath={`url(#${id}-ahead)`} className="fill-positive" opacity={0.16} />
              <path data-wash="behind" d={between} clipPath={`url(#${id}-behind)`} className="fill-negative" opacity={0.16} />
            </>
          ) : null}
          {reference ? <path data-line="index" d={pathOf(reference, x, y)} fill="none" className="stroke-ink-3" strokeWidth={1.5} strokeDasharray="6 4" strokeLinejoin="round" vectorEffect="non-scaling-stroke" /> : null}
          <path data-line="own" d={pathOf(own, x, y)} fill="none" className="stroke-ink" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
        </svg>
        {end ? <span aria-hidden className="absolute h-[12px] w-[12px] -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-panel bg-ink" style={end} /> : null}
        {marks.map((mark) => (
          <span key={mark} aria-hidden className="absolute left-full -translate-y-1/2 whitespace-nowrap pl-[10px] text-small tabular-nums text-ink-3" style={{ top: `${y(mark).toFixed(1)}%` }}>
            {format(mark)}
          </span>
        ))}
        <FootDays days={days} />
        {inOrder.map(({ pin, place }) => {
          const value = own[pin.at];
          if (!finite(value)) return null;
          const left = x(pin.at);
          const down = y(value);
          const open = openPin === place;
          const words = pin.detail ? `${pin.title}, ${pin.detail}` : pin.title;
          // The words open on the side of the mark with more room: under it in the top half of the plot, over
          // it in the lower half. They sit in a row across the plot, beside the mark and not inside it: the
          // room either side of them is shared in the mark's own proportion, so they stay over the mark, never
          // leave the plot, and a long line wraps at the plot's width (Lyra-marketing, 24 Dec 2026: at 320
          // they ran off the card).
          const under = down < 50;
          const upDown = under ? { top: `calc(${down.toFixed(1)}% + 14px)` } : { bottom: `calc(${(100 - down).toFixed(1)}% + 14px)` };
          const target = 'grid h-[44px] w-[44px] place-items-center';
          const shape = pin.number !== undefined ? <NumberDot number={pin.number} /> : pin.kind ? <PinShape kind={pin.kind} /> : null;
          return (
            <Fragment key={`${pin.kind ?? pin.number}-${pin.at}-${place}`}>
              {onPin && pin.number !== undefined ? (
                <button
                  type="button"
                  data-pin-press={pin.number}
                  aria-label={`${pin.number}. ${words}`}
                  aria-pressed={open}
                  onClick={(event) => {
                    const pressed = nearest(event, place);
                    onPin(openPin === pressed ? null : pressed);
                  }}
                  className={PRESS_AREA}
                  style={pressArea(place)}
                />
              ) : null}
              <span data-pin={pin.kind ?? 'number'} className={`absolute -translate-x-1/2 -translate-y-1/2 ${pin.number !== undefined ? 'pointer-events-none' : ''} ${open ? 'z-10' : ''}`} style={{ left: `${left.toFixed(1)}%`, top: `${down.toFixed(1)}%` }}>
                {onPin && pin.number === undefined ? (
                  <button type="button" aria-label={words} aria-pressed={open} onClick={() => onPin(open ? null : place)} className={`${target} rounded-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-focus`}>
                    {shape}
                  </button>
                ) : (
                  <span className={target}>{shape}</span>
                )}
              </span>
              {open ? (
                <span aria-hidden data-pin-label={under ? 'under' : 'over'} className="pointer-events-none absolute inset-x-0 z-20 flex" style={upDown}>
                  <span data-pin-room="before" className="basis-0" style={{ flexGrow: left }} />
                  <span className="max-w-full flex-none rounded-control bg-ink px-[8px] py-[4px] text-small text-panel [overflow-wrap:anywhere]">
                    <b className="block font-semibold">{pin.title}</b>
                    {pin.detail ? <span className="block">{pin.detail}</span> : null}
                  </span>
                  <span data-pin-room="after" className="basis-0" style={{ flexGrow: 100 - left }} />
                </span>
              ) : null}
            </Fragment>
          );
        })}
      </div>
    </div>
  );
}

/** One theme in `ThemeMap`: `weight` sets its size (the names Lyra scans in it), `move` its colour, `text` the move as printed. */
export type ThemeBlock = { name: string; weight: number; move: number; text: string; href?: string };

type Box = { left: number; top: number; width: number; height: number };

/** 80 of the 254px a map has on a 320 phone: the longest theme name in the widest font a phone falls back to, and its edges. */
const LEAST_WIDTH = (80 / 254) * 100;

/** 46 of a tall map's 288px: 44 to press, and the 1px each side that parts a block from its neighbours. */
const LEAST_HEIGHT = (46 / 288) * 100;
/** The most blocks `fairMap` tries every arrangement of: six take a few thousand steps, eight a hundred thousand. */
const MOST_TRIED = 6;
/** Room for rounding when two sizes are compared, in percent. */
const HAIR = 1e-6;

/** The map is drawn about 2.6 times as wide as it is high, and a block reads best about twice as wide as high. */
const MAP_SHAPE = 2.6;
const BLOCK_SHAPE = 2;
const offShape = (box: Box) => (box.width > 0 && box.height > 0 ? Math.abs(Math.log((box.width * MAP_SHAPE) / box.height / BLOCK_SHAPE)) : 99);

/**
 * Splits a box among blocks so each one's area is its share of the weight: the heavier part first, side by side
 * or one over the other, whichever leaves the two parts nearer the shape a name and a figure fit in. With `least`,
 * no block is narrower than that many percent of the map where the map has room: `besideWidth` moves the cut.
 */
function layOut(blocks: ThemeBlock[], box: Box, out: Array<{ block: ThemeBlock; box: Box }>, least = 0) {
  layOutIn(blocks, box, out, least);
}

/** The narrowest block these get in this box. */
function narrowest(blocks: ThemeBlock[], box: Box, least: number): number {
  const out: Array<{ block: ThemeBlock; box: Box }> = [];
  layOutIn(blocks, box, out, least);
  return Math.min(...out.map((placed) => placed.box.width));
}

/**
 * How wide the first of two parts is, side by side, so that no block in either is narrower than `least`. A part's
 * blocks widen with it, so a part whose narrowest block falls short needs that much more, and takes it from the part
 * beside it as far as that one can spare. With no room for both, each gets its share of what they need.
 */
function besideWidth(first: ThemeBlock[], rest: ThemeBlock[], box: Box, share: number, least: number): number {
  const natural = box.width * share;
  const needs = (blocks: ThemeBlock[], width: number) => (width * least) / narrowest(blocks, { ...box, width }, least);
  const [firstNeeds, restNeeds] = [needs(first, natural), needs(rest, box.width - natural)];
  if (firstNeeds + restNeeds > box.width) return (box.width * firstNeeds) / (firstNeeds + restNeeds);
  return Math.min(Math.max(natural, firstNeeds), box.width - restNeeds);
}

function layOutIn(blocks: ThemeBlock[], box: Box, out: Array<{ block: ThemeBlock; box: Box }>, least: number) {
  if (blocks.length === 0) return;
  if (blocks.length === 1) {
    out.push({ block: blocks[0]!, box });
    return;
  }
  const total = blocks.reduce((sum, block) => sum + block.weight, 0);
  let cut = 1;
  let head = blocks[0]!.weight;
  while (cut < blocks.length - 1 && head + blocks[cut]!.weight <= total / 2) {
    head += blocks[cut]!.weight;
    cut += 1;
  }
  const share = head / total;
  const across = least > 0 ? besideWidth(blocks.slice(0, cut), blocks.slice(cut), box, share, least) : box.width * share;
  const beside: [Box, Box] = [{ ...box, width: across }, { ...box, left: box.left + across, width: box.width - across }];
  const stacked: [Box, Box] = [{ ...box, height: box.height * share }, { ...box, top: box.top + box.height * share, height: box.height * (1 - share) }];
  const [firstBox, restBox] = offShape(beside[0]) + offShape(beside[1]) <= offShape(stacked[0]) + offShape(stacked[1]) ? beside : stacked;
  layOutIn(blocks.slice(0, cut), firstBox, out, least);
  layOutIn(blocks.slice(cut), restBox, out, least);
}

type Placed = Array<{ block: ThemeBlock; box: Box }>;
const wideAndHigh = (box: Box) => box.width >= LEAST_WIDTH - HAIR && box.height >= LEAST_HEIGHT - HAIR;
const areaOf = (box: Box) => box.width * box.height;

/** Every block wide enough for its name and high enough to press, and none as big as one that weighs more. */
function readsRight(placed: Placed): boolean {
  return placed.every((one) => wideAndHigh(one.box) && placed.every((other) => one.block.weight <= other.block.weight || areaOf(one.box) > areaOf(other.box) + HAIR));
}

/** The best-shaped way to place blocks in a box by these weights with none too small, or null when there is none. */
function bestFit(weights: number[], box: Box): { off: number; boxes: Box[] } | null {
  if (!wideAndHigh(box)) return null;
  if (weights.length === 1) return { off: offShape(box), boxes: [box] };
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  let best: { off: number; boxes: Box[] } | null = null;
  let head = 0;
  for (let cut = 1; cut < weights.length; cut += 1) {
    head += weights[cut - 1]!;
    const share = head / total;
    const ways: Array<[Box, Box]> = [
      [{ ...box, width: box.width * share }, { ...box, left: box.left + box.width * share, width: box.width * (1 - share) }],
      [{ ...box, height: box.height * share }, { ...box, top: box.top + box.height * share, height: box.height * (1 - share) }],
    ];
    for (const [firstBox, restBox] of ways) {
      const first = bestFit(weights.slice(0, cut), firstBox);
      const rest = first && bestFit(weights.slice(cut), restBox);
      if (rest && (!best || first.off + rest.off < best.off - HAIR)) best = { off: first.off + rest.off, boxes: [...first.boxes, ...rest.boxes] };
    }
  }
  return best;
}

/**
 * A tall map, heaviest first. `layOut` draws it where that reads right. Where it does not (a block too narrow or too
 * low, or a lighter one drawn bigger), the weights are brought closer together, a twentieth at a time, until an
 * arrangement fits. That never changes which of two is bigger, so "a bigger block holds more" is true on every map.
 */
function fairMap(blocks: ThemeBlock[]): Placed {
  const whole: Box = { left: 0, top: 0, width: 100, height: 100 };
  const first: Placed = [];
  layOut(blocks, whole, first, LEAST_WIDTH);
  if (blocks.length > MOST_TRIED || readsRight(first)) return first;
  const even = blocks.reduce((sum, block) => sum + block.weight, 0) / blocks.length;
  for (let step = 0; step <= 20; step += 1) {
    const fit = bestFit(blocks.map((block) => block.weight + ((even - block.weight) * step) / 20), whole);
    if (fit) return blocks.map((block, order) => ({ block, box: fit.boxes[order]! }));
  }
  return first;
}

/**
 * Themes as a map, as home-v3.html draws "Themes this week": one block a theme, its area by `weight` (how many
 * names Lyra scans in it), green for a rise and red for a fall, pale under 1% and solid from 1%, grey for no
 * move. Each block prints its name and its move (on one line where the block is wide, the move under the name
 * where it is narrow), so the colour never says it alone; a block too small for its words still says them to a
 * screen reader. A block with `href` opens the theme. 120px high, or 288 with `tall`: the height at which the
 * smallest of Home's five themes can still be pressed on a 320 phone. There every block is also kept wide enough
 * for its name, so an area can be a little off its share (on Home the two smallest are 8% over, AI 3% under), and with
 * up to six themes a bigger block always holds more (`fairMap`). The caller picks
 * the themes; the heaviest sits first. `label` names the list ("Themes this week").
 *
 * It is the money map too (portfolio-v3.html): one block a holding, `weight` the money held in it, `move`
 * and `text` its move today. Nothing else changes.
 */
export function ThemeMap({ blocks, label, tall = false }: { blocks: ThemeBlock[]; label: string; tall?: boolean }) {
  const shown = blocks.filter((block) => Number.isFinite(block.weight) && block.weight > 0 && Number.isFinite(block.move)).sort((a, b) => b.weight - a.weight);
  if (shown.length === 0) return null;
  let placed: Placed = [];
  if (tall) placed = fairMap(shown);
  else layOut(shown, { left: 0, top: 0, width: 100, height: 100 }, placed);
  return (
    <ul aria-label={label} className={`relative ${tall ? 'h-[288px]' : 'h-[120px]'}`}>
      {placed.map(({ block, box }) => {
        const strong = Math.abs(block.move) >= 1;
        const fill = block.move > 0 ? (strong ? 'bg-positive text-panel' : 'bg-positive-tint text-ink') : block.move < 0 ? (strong ? 'bg-negative text-panel' : 'bg-negative-tint text-ink') : 'bg-well text-ink';
        const look = `flex h-full w-full flex-wrap content-start gap-x-[6px] overflow-hidden rounded-[4px] px-[6px] py-[4px] text-small leading-[1.3] ${fill}`;
        const inside = (
          <>
            <b className="max-w-full truncate font-semibold">{block.name}</b>
            <span className="tabular-nums">{block.text}</span>
          </>
        );
        return (
          <li key={block.name} data-theme-block={block.name} className="absolute p-[1px]" style={{ left: `${box.left}%`, top: `${box.top}%`, width: `${box.width}%`, height: `${box.height}%` }}>
            {block.href ? (
              <Link href={block.href} prefetch={loadsAhead(block.href)} aria-label={`${block.name} ${block.text}`} className={look}>
                {inside}
              </Link>
            ) : (
              <div className={look}>{inside}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** What a mark on a line stands for. The shape tells them apart: colour never does. */
export type PinKind = 'buy' | 'sell' | 'dividend' | 'results' | 'insider';

/**
 * One mark on your line in `AgainstIndexChart`. `at` is the day it happened, as a place in the chart's own
 * list of figures, so a mark always sits on its true date. `title` is the label's bold line ("Bought · 3 Nov
 * 2024") and `detail` the line under it ("20 NVDA at US$141.20"). A mark has a `kind`, drawn as that kind's
 * shape, or a `number`, drawn as a numbered dot whose number leads the matching row in a list under the
 * chart (`NumberDot`), as ticker-v3.html draws What is new.
 */
export type ChartPin = { at: number; title: string; detail?: string } & ({ kind: PinKind; number?: undefined } | { number: number; kind?: undefined });

/**
 * A number on an ink dot, 20px: the mark on the line and the same mark at the start of its row, so a reader
 * can match the two. One or two digits. It is silent: the row's words, or the mark's button, say the number.
 */
export function NumberDot({ number }: { number: number }) {
  return (
    <span aria-hidden data-number-dot={number} className="grid h-[20px] min-w-[20px] shrink-0 place-items-center rounded-full border-2 border-panel bg-ink px-[2px] text-small font-semibold leading-none tabular-nums text-panel">
      {number}
    </span>
  );
}

const PIN_WORD: Record<PinKind, string> = { buy: 'Bought', sell: 'Sold', dividend: 'Dividend', results: 'Results', insider: 'Insider buying' };

/**
 * A mark's shape, 12px, in ink: a triangle pointing up for a buy and down for a sale, a filled dot for a
 * dividend, a diamond for results day and a ring for insider buying. The panel-coloured edge keeps it clear of
 * the line it sits on.
 */
export function PinShape({ kind }: { kind: PinKind }) {
  const edge = 'stroke-panel';
  return (
    <svg aria-hidden data-shape={kind} viewBox="0 0 16 16" className="h-[14px] w-[14px] shrink-0 overflow-visible">
      {kind === 'buy' ? <path d="M8 2 15 14H1Z" className={`fill-ink ${edge}`} strokeWidth={1.5} strokeLinejoin="round" /> : null}
      {kind === 'sell' ? <path d="M1 2H15L8 14Z" className={`fill-ink ${edge}`} strokeWidth={1.5} strokeLinejoin="round" /> : null}
      {kind === 'dividend' ? <circle cx="8" cy="8" r="6" className={`fill-ink ${edge}`} strokeWidth={1.5} /> : null}
      {kind === 'results' ? <path d="M8 1 15 8 8 15 1 8Z" className={`fill-ink ${edge}`} strokeWidth={1.5} strokeLinejoin="round" /> : null}
      {kind === 'insider' ? <circle cx="8" cy="8" r="5" className="fill-panel stroke-ink" strokeWidth={3} /> : null}
    </svg>
  );
}

/**
 * The legend for marks on a line: each shape with its word, 12px, for the kinds this chart shows and no
 * others. Put it under the chart beside `ChartKeys`. `label` names the list ("Marks on the line").
 */
export function PinKeys({ kinds, label }: { kinds: PinKind[]; label: string }) {
  const shown = (Object.keys(PIN_WORD) as PinKind[]).filter((kind) => kinds.includes(kind));
  if (shown.length === 0) return null;
  return (
    <ul aria-label={label} className="flex flex-wrap gap-x-[12px] gap-y-[4px] text-small text-ink-2">
      {shown.map((kind) => (
        <li key={kind} className="inline-flex min-h-[24px] items-center gap-[6px]">
          <PinShape kind={kind} />
          {PIN_WORD[kind]}
        </li>
      ))}
    </ul>
  );
}

/**
 * One holding in `HoldingTiles`. `since` is its return over the card's span as printed ("+22.0%") and
 * `price` its last price; `day` is today's move in words ("+0.8% today"). `values` is its line over the
 * card's span, drawn in `slot`, the colour that holding keeps on every picture. `href` opens its page.
 */
export type HoldingTile = {
  symbol: string;
  company?: string;
  since: string;
  sinceTone: keyof typeof MOVE_TEXT;
  price: string;
  day?: string;
  dayTone?: keyof typeof MOVE_TEXT;
  /** Percent changes from where the line begins, or from the price paid: every tile's line is drawn on one scale. */
  values?: Array<number | null>;
  /** The level the dashed line sits at when that is not the first figure: 0 for a gain since bought, the price paid. */
  start?: number;
  /** The days of the line's first and last figure (YYYY-MM-DD), named under it (`LineDays`). Not drawn without a line. */
  days?: { from: string; to: string };
  /** A few quiet words under the line, such as "Bought 12 Jun". They wrap and are never cut. */
  note?: string;
  slot: SeriesSlot;
  href?: string;
  /**
   * Opens the holding in place (a sheet), in place of a page: the tile is then a button named by its
   * symbol, and nothing is fetched ahead of the tap. Wins over `href`.
   */
  onOpen?: () => void;
  /** What the page calls this holding, so the keyboard comes back to its tile. Its symbol without one. */
  openKey?: string;
};

/**
 * A small chart for each holding, two across, as portfolio-v3.html draws them: the logo, the symbol with its
 * return over the span beside it, the holding's line in its own colour with a dashed start, then the price
 * and today's move. `days` names the line's own two days under it. A tile with `href`
 * opens that holding's page; one with `onOpen` opens it in place. `label` names the list ("Your holdings"). A symbol given twice (held in two accounts)
 * gets two tiles. The lines share one scale, named once under the tiles.
 */
export function HoldingTiles({ tiles, label }: { tiles: HoldingTile[]; label: string }) {
  if (tiles.length === 0) return null;
  const tileLook = 'grid w-full min-w-0 content-start gap-[6px] rounded-control border border-line p-[8px] text-left';
  const range = oneScale(tiles.map(({ values }) => values));
  const list = (
    <ul aria-label={label} className="grid grid-cols-2 gap-[8px]">
      {tiles.map(({ symbol, company, since, sinceTone, price, day, dayTone = 'flat', values, start, days, note, slot, href, onOpen, openKey }, place) => {
        const inside = (
          <>
            <span className="flex min-w-0 items-center gap-[8px]">
              <LogoTile symbol={symbol} name={company} size="tile" />
              <span className="min-w-0">
                <span className="block truncate text-sub font-semibold text-ink">{symbol}</span>
                <span className={`block text-small tabular-nums ${MOVE_TEXT[sinceTone]}`}>{since}</span>
              </span>
            </span>
            {values ? <Spark values={values} wide slot={slot} start={start} range={range} /> : null}
            {days && values && values.filter(finite).length > 1 ? <LineDays from={days.from} to={days.to} /> : null}
            {note ? <span className="block break-words text-small text-ink-3">{note}</span> : null}
            <span className="block text-small">
              <span className="block truncate tabular-nums text-ink-2">{price}</span>
              {day ? <span className={`block truncate tabular-nums ${MOVE_TEXT[dayTone]}`}>{day}</span> : null}
            </span>
          </>
        );
        return (
          <li key={`${symbol}-${place}`} className="flex min-w-0">
            {onOpen ? (
              <button type="button" data-open-holding={openKey ?? symbol} onClick={onOpen} className={`${tileLook} transition hover:bg-well`}>
                {inside}
              </button>
            ) : href ? (
              <Link href={href} prefetch={false} className={`${tileLook} transition hover:bg-well`}>
                {inside}
              </Link>
            ) : (
              <div className={tileLook}>{inside}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
  return range ? (
    <>
      {list}
      <p data-line-range className="mt-[8px] text-xs text-ink-3">Every chart runs from {lineRangeWords(range)}.</p>
    </>
  ) : list;
}

/** Dates closer along the line than this share of it would overlap as dots, so the later one steps up. */
const DATE_DOT_APART = 0.04;
/** How far a stepped-up date sits above the one under it, in px: most of a dot, so the two read as a pair. */
const DATE_DOT_STEP = 10;

/** One date on a `DatesLine`: `at` is how far along the line it falls, 0 at the start to 1 at the end. */
export type DateDot = { name: string; at: number; slot: SeriesSlot };

/**
 * Dates along one line, as portfolio-v3.html draws the dividends coming: a dot for each date in its
 * holding's colour, on its true place between the two ends, with the months named under the line. It is a
 * picture of WHEN only: put `ChartKeys` under it to say which holding, what day and how much. `ticks` are
 * the words under the line and where they sit (0 to 1). `label` is what a screen reader hears, in the
 * caller's words ("Three dividends from January to April: ..."). A dot outside 0 to 1 is left out. Two
 * dates on one spot do not hide each other: the later one sits one dot up, so both can be counted.
 */
export function DatesLine({ dots, ticks, label }: { dots: DateDot[]; ticks: Array<{ text: string; at: number }>; label: string }) {
  const inside = (at: number) => Number.isFinite(at) && at >= 0 && at <= 1;
  const shown = dots.filter((dot) => inside(dot.at));
  if (shown.length === 0) return null;
  // Two dates on one day, or days apart by less than a dot, would sit on one spot and read as one. Each
  // takes the lowest level no nearby earlier date holds: the first on the line, the next one dot up.
  const levels: number[] = [];
  shown.forEach((dot, place) => {
    const taken = new Set(shown.slice(0, place).flatMap((before, earlier) => (Math.abs(before.at - dot.at) < DATE_DOT_APART ? [levels[earlier]!] : [])));
    let level = 0;
    while (taken.has(level)) level += 1;
    levels.push(level);
  });
  const top = Math.max(...levels);
  return (
    <div role="img" aria-label={label} className="px-[8px] pb-[28px]" style={{ paddingTop: 12 + top * DATE_DOT_STEP }}>
      <div className="relative h-[2px] bg-line-strong">
        {shown.map((dot, place) => (
          <span
            key={`${dot.name}-${place}`}
            data-date-dot={dot.name}
            data-level={levels[place]}
            className={`absolute h-[12px] w-[12px] -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-panel ${look(dot.slot).bg}`}
            style={{ left: `${(dot.at * 100).toFixed(1)}%`, top: `calc(50% - ${levels[place]! * DATE_DOT_STEP}px)` }}
          />
        ))}
        {ticks.filter((tick) => inside(tick.at)).map((tick, place) => {
          const lean = tick.at === 0 ? '' : tick.at === 1 ? '-translate-x-full' : '-translate-x-1/2';
          return (
            <span key={`${tick.text}-${place}`} className={`absolute top-full mt-[10px] whitespace-nowrap text-small text-ink-3 ${lean}`} style={{ left: `${(tick.at * 100).toFixed(1)}%` }}>
              {tick.text}
            </span>
          );
        })}
      </div>
    </div>
  );
}

/**
 * A dot a check, as portfolio-v3.html draws a holding's health: filled for a check that passed and hollow
 * for one that did not. A check that did not pass differs by shape, never by red (the founder, 24 Dec 2026).
 * It says the count aloud ("5 of 6 checks pass") unless the row's own words already do, when the caller
 * passes `quiet`. Which check it was is one tap down, not here. Nothing draws with no checks, or with a
 * count that is not a number.
 */
export function CheckDots({ passed, total, quiet = false }: { passed: number; total: number; quiet?: boolean }) {
  // A count that was not read is not nought: it draws nothing, and never says "NaN of NaN checks pass".
  if (!Number.isFinite(passed) || !Number.isFinite(total)) return null;
  const all = Math.max(0, Math.floor(total));
  const good = Math.max(0, Math.min(all, Math.floor(passed)));
  if (all === 0) return null;
  const said = quiet ? { 'aria-hidden': true } : { role: 'img', 'aria-label': `${good} of ${all} checks pass` };
  return (
    <span {...said} className="inline-flex shrink-0 gap-[4px]">
      {Array.from({ length: all }, (_, place) => (
        <span key={place} data-check={place < good ? 'pass' : 'not'} className={`h-[10px] w-[10px] rounded-full ${place < good ? 'bg-ink-2' : 'border-2 border-line-strong'}`} />
      ))}
    </span>
  );
}
