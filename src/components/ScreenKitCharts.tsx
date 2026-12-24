/**
 * Kit pictures for visual standard v3 (the founder, 24 Dec 2026: "all owned stocks and like a S&P avg. and
 * each with it's own colour"), as portfolio-v3.html and home-v3.html draw them: several named lines against
 * a dashed index, the legend that names them, bars that run up and down from one line, and a bar split into
 * named parts. Kept apart from ScreenKitCards.tsx so these can land on their own.
 *
 * Colour stands for a NAME here, never for good or bad: a holding takes one series colour and keeps it on
 * every picture. The colour never carries the name alone, so each piece prints the name beside its colour.
 */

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

const STEPS = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000];

/**
 * The scale every line shares: round gridlines that always include nought, top first, and the two ends of the
 * plot. A figure a little past the last gridline (under 15% of a step) stretches the plot to itself, so a line
 * that ends at +41% does not buy an empty band up to +60%; further past, the next gridline is drawn.
 */
function scaleFor(low: number, high: number): { marks: number[]; top: number; bottom: number } {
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

const signedPercent = (value: number) => `${value > 0 ? '+' : ''}${value}%`;
const finite = (value: number | null | undefined): value is number => typeof value === 'number' && Number.isFinite(value);

/**
 * Several named lines on one scale, as portfolio-v3.html draws each holding against the index: 176px high,
 * 2px lines in the series colours with a dot where each ends, the index dashed in grey underneath, round
 * gridlines with their figures down the right edge and the days along the foot. Every line is a change from
 * the period's start (percent by default), so one scale serves them all: never a second axis.
 *
 * A line draws from its first figure, so a share bought part-way starts part-way along. The chart names no
 * line itself: put `ChartKeys` under it. `label` is what a screen reader hears, in words the caller builds
 * from the same figures ("Four holdings over six months against the S&P 500: NVDA up 38%, ..."). It brings
 * its own room for the figures (48px right, 24px under) and no padding. Nothing draws until one line has two
 * figures.
 */
export function LinesChart({
  lines,
  index,
  days = [],
  label,
  format = signedPercent,
}: {
  lines: ChartLine[];
  index?: Array<number | null> | null;
  days?: string[];
  label: string;
  format?: (value: number) => string;
}) {
  const drawn = lines.filter((line) => line.points.filter(finite).length >= 2);
  if (drawn.length === 0) return null;
  const reference = index && index.filter(finite).length >= 2 ? index : null;
  const every = [...drawn.flatMap((line) => line.points), ...(reference ?? [])].filter(finite);
  const { marks, top, bottom } = scaleFor(Math.min(...every), Math.max(...every));
  const length = Math.max(...drawn.map((line) => line.points.length), reference?.length ?? 0);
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
        {marks.map((mark) => (
          <span key={mark} aria-hidden className="absolute left-full -translate-y-1/2 whitespace-nowrap pl-[10px] text-small tabular-nums text-ink-3" style={{ top: `${y(mark).toFixed(1)}%` }}>
            {format(mark)}
          </span>
        ))}
        {days.map((day, position) => {
          const at = days.length > 1 ? (position / (days.length - 1)) * 100 : 0;
          const lean = at === 0 ? '' : at === 100 ? '-translate-x-full' : '-translate-x-1/2';
          return (
            <span key={`${day}-${position}`} aria-hidden className={`absolute top-full mt-[6px] whitespace-nowrap text-small text-ink-3 ${lean}`} style={{ left: `${at}%` }}>
              {day}
            </span>
          );
        })}
      </div>
    </div>
  );
}

/** One name in a chart's legend. `slot="index"` is the dashed index; `value` is its figure, sign included ("+38%"). */
export type ChartKey = { name: string; value?: string; slot: SeriesSlot | 'index' };

/**
 * The legend under a chart, as the renders' `.keys` draw it: a dot in the line's colour (a short dashed line
 * for the index), the name in bold ink and its figure beside it, 12px, wrapping where it must. The words stay
 * in ink: the dot carries the colour. `label` names the list for a screen reader ("Holdings in the chart").
 */
export function ChartKeys({ keys, label }: { keys: ChartKey[]; label: string }) {
  if (keys.length === 0) return null;
  return (
    <ul aria-label={label} className="flex flex-wrap gap-x-[12px] gap-y-[4px] text-small text-ink-2">
      {keys.map(({ name, value, slot }) => (
        <li key={name} className="inline-flex min-h-[24px] items-center gap-[6px]">
          {slot === 'index' ? (
            <span aria-hidden className="w-[16px] shrink-0 border-t-2 border-dashed border-ink-3" />
          ) : (
            <span aria-hidden className={`h-[10px] w-[10px] shrink-0 rounded-full ${look(slot).bg}`} />
          )}
          <span className={slot === 'index' ? undefined : 'font-semibold text-ink'}>{name}</span>
          {value ? <span className="tabular-nums">{value}</span> : null}
        </li>
      ))}
    </ul>
  );
}

/** One bar of `MoveBars`: `value` sets its side and length, `text` is the figure as printed ("+A$410", "-1.4%"). */
export type MoveBar = { name: string; value: number; text: string; slot?: SeriesSlot };

/**
 * Bars that run up and down from one line, as the renders draw "What moved your portfolio today" and "Biggest
 * moves": one row a name, a rise to the right in green and a fall to the left in red, the figure at the end
 * of the row in the same green or red. Every bar is on one scale, and the line sits where the largest fall
 * and the largest rise leave it, so a day with small falls does not waste half the width. A `slot` puts the
 * name's own colour dot before it. The caller orders the rows and formats each figure. `label` names the
 * list for a screen reader.
 */
export function MoveBars({ rows, label }: { rows: MoveBar[]; label: string }) {
  const shown = rows.filter((row) => Number.isFinite(row.value));
  if (shown.length === 0) return null;
  const rise = Math.max(0, ...shown.map((row) => row.value));
  const fall = Math.max(0, ...shown.map((row) => -row.value));
  const span = rise + fall;
  const nought = span > 0 ? (fall / span) * 100 : 0;
  return (
    <ul aria-label={label} className="grid gap-[4px] text-sub">
      {shown.map(({ name, value, text, slot }) => {
        const width = span > 0 ? (Math.abs(value) / span) * 100 : 0;
        const tone = value > 0 ? 'text-positive' : value < 0 ? 'text-negative-soft' : 'text-ink';
        return (
          <li key={name} className="grid min-h-[28px] grid-cols-[84px_minmax(0,1fr)_auto] items-center gap-[8px]">
            <span className="inline-flex min-w-0 items-center gap-[6px] font-semibold text-ink">
              {slot === undefined ? null : <span aria-hidden className={`h-[10px] w-[10px] shrink-0 rounded-full ${look(slot).bg}`} />}
              <span className="truncate">{name}</span>
            </span>
            <span aria-hidden className="relative block h-[12px]">
              <span className="absolute bottom-[-6px] top-[-6px] w-px bg-line-strong" style={{ left: `${nought}%` }} />
              {value > 0 ? <span data-bar="up" className="absolute inset-y-0 min-w-[2px] rounded-r-[4px] bg-positive" style={{ left: `${nought}%`, width: `${width}%` }} /> : null}
              {value < 0 ? <span data-bar="down" className="absolute inset-y-0 min-w-[2px] rounded-l-[4px] bg-negative" style={{ right: `${100 - nought}%`, width: `${width}%` }} /> : null}
            </span>
            <span className={`min-w-[64px] text-right font-semibold tabular-nums ${tone}`}>{text}</span>
          </li>
        );
      })}
    </ul>
  );
}

/** One part of a `SplitBar`. `tone` is its series colour, `'positive'` for a part that passed, or `'off'` for a hollow one. */
export type SplitPart = { name: string; share: number; tone: SeriesSlot | 'positive' | 'off' };

/**
 * One bar split into named parts, as the renders draw a book by holding (each part its holding's colour, as
 * wide as its share) and a company's health checks (a filled green part for a pass, a hollow one for a check
 * that did not pass: it differs by shape, never by red, the founder, 24 Dec 2026). 8px high, 2px between
 * parts. The bar names nothing itself, so the rows under it carry the names and figures; `label` says the
 * same to a screen reader ("NVDA 34%, BHP.AX 27%, ..." or "Passes 4 of 5 checks"). A part with no share is
 * left out.
 */
export function SplitBar({ parts, label }: { parts: SplitPart[]; label: string }) {
  const shown = parts.filter((part) => Number.isFinite(part.share) && part.share > 0);
  if (shown.length === 0) return null;
  return (
    <div role="img" aria-label={label} className="flex h-[8px] gap-[2px] overflow-hidden rounded-full">
      {shown.map(({ name, share, tone }) => {
        const fill = tone === 'off' ? 'border-2 border-line-strong' : tone === 'positive' ? 'bg-positive' : look(tone).bg;
        return <span key={name} data-part={name} className={`block min-w-[2px] basis-0 ${fill}`} style={{ flexGrow: share }} />;
      })}
    </div>
  );
}
