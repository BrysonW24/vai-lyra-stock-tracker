/**
 * Upright columns on one scale, as goal-teach-b-v3.html draws them: what each year adds, years that rose and fell, how
 * much of each share is past a limit. Rows of bars lying down are `MoveBars` and `RangeBar`; a price is `PriceChart`.
 */
import { scaleFor } from '@/components/ScreenKitCharts';

/** `plain` is the kit's first blue, `positive` and `negative` a gain and a loss, `past` a figure over a limit, in amber. */
export type ColumnTone = 'plain' | 'ink' | 'quiet' | 'positive' | 'negative' | 'past';

export type Column = {
  /** What the column is: "CBA", "2008", "Year 1". */
  name: string;
  /** Null when it is not known: the place is kept and nothing is drawn, so it never reads as nought. */
  value: number | null;
  /** Left out, it is `past` over the chart's level and `plain` otherwise. */
  tone?: ColumnTone;
  /** A second part standing on the first: what is gone, on what is still there. Only on a column above nought. */
  over?: { value: number; tone: ColumnTone };
  /** The column's own figure, printed over it ("38%"). For five columns or fewer. */
  text?: string;
  /** Dark words that point at this one column ("Average 10.0%"). One a chart, and not with a level. */
  tip?: string;
};

/** Words along the foot that sit between columns: `edge` 0 is the left end, 1 is after the first column. */
export type FootWord = { says: string; edge: number };

const FILL: Record<ColumnTone, string> = { plain: 'bg-series-1', ink: 'bg-ink', quiet: 'bg-ink-3', positive: 'bg-positive', negative: 'bg-negative', past: 'bg-accent' };

/** The plot's height, and the narrowest it is ever drawn: in a card on a 320 phone. Pixels. */
const PLOT = 176;
const NARROW = 208;
const TEXT = 18;
const TIP = 24;
const GAP = 6;
/** Room for dark words at 12px, a little over what they need. */
const roomFor = (says: string) => says.length * 7 + 16;
const finite = (value: number | null): value is number => typeof value === 'number' && Number.isFinite(value);

/** The kit's round gridlines (`scaleFor`), for large amounts too: 15,400 gets lines at 5k, 10k and 15k. */
export function columnScale(low: number, high: number): { marks: number[]; top: number; bottom: number } {
  const span = Math.max(high, 0) - Math.min(low, 0);
  const unit = span >= 1000 ? 10 ** (Math.floor(Math.log10(span)) - 2) : 1;
  const { marks, top, bottom } = scaleFor(low / unit, high / unit);
  return { marks: marks.map((mark) => mark * unit + 0), top: top * unit, bottom: bottom * unit };
}

/**
 * The chart: 176px high, gridlines with their figures down the right, and a column for each figure, standing on nought
 * or hanging from it. `label` is what a screen reader hears for all of it, figures included: everything drawn is
 * silent. `foot` is each column's name (`each`, for up to five), only the first and the last (`ends`), or words of its
 * own between columns. `marks` sets the gridlines where the round ones do not suit ([100, 50, 0] as All, Half, None).
 * `level` is a dashed line across with its name on it; where the columns leave the name no room, it goes under the
 * chart. `unit` says what the scale counts ("Years"). It brings its own room and no padding, up to 20 columns fit a 320
 * phone, and with no figure known it draws nothing. While it loads: `ChartOutline` at 176.
 */
export function ColumnsChart({ columns, label, format = String, foot = 'each', marks: given, level = null, unit }: {
  columns: Column[];
  label: string;
  format?: (value: number) => string;
  foot?: 'each' | 'ends' | FootWord[];
  marks?: number[];
  level?: { value: number; name: string } | null;
  unit?: string;
}) {
  const ends = columns.map(({ value, over }) => (finite(value) ? value + (over && value >= 0 ? Math.max(0, over.value) : 0) : null));
  const known = ends.filter(finite);
  if (known.length === 0) return null;
  const low = Math.min(0, ...known, level?.value ?? 0);
  const high = Math.max(0, ...known, level?.value ?? 0);
  const { marks, ...edges } = given?.length ? { marks: given, top: Math.max(high, ...given), bottom: Math.min(low, ...given) } : columnScale(low, high);
  // Every figure nought: the line of nought sits at the foot, not at the top.
  const top = edges.top === edges.bottom ? edges.bottom + 1 : edges.top;
  const y = (value: number) => ((top - value) / (top - edges.bottom)) * PLOT;
  const nought = y(0);
  const slot = 100 / columns.length;

  /** What each column covers, its printed figure included. A hanging column's figure sits above nought, clear of the foot. */
  const drawn = columns.map(({ text }, at) => {
    const end = ends[at] ?? null;
    if (end === null) return null;
    const standing = end >= 0;
    return { standing, end: y(end), from: (standing ? y(end) : nought) - (text ? TEXT : 0), to: standing ? nought : y(end) };
  });

  /** Dark words over a standing column or under a hanging one, clear of every column they reach on the narrowest phone. */
  const tips = columns.flatMap(({ name, tip }, at) => {
    const own = drawn[at];
    if (!tip || !own) return [];
    const share = (at + 0.5) / columns.length;
    const from = share * (NARROW - roomFor(tip));
    const near = drawn.flatMap((other, place) => (other && (place / columns.length) * NARROW < from + roomFor(tip) && ((place + 1) / columns.length) * NARROW > from ? [other] : []));
    return [{ key: name, says: tip, share, top: own.standing ? Math.min(...near.map((other) => other.from)) - GAP - TIP : Math.max(...near.map((other) => other.to)) + GAP }];
  });

  /** The level's name goes over its line, in the widest stretch where no column comes through. */
  const line = level ? y(level.value) : 0;
  let stretch = { from: 0, count: 0 };
  let count = 0;
  drawn.forEach((column, at) => {
    count = column && column.from < line - 1 ? 0 : count + 1;
    if (count > stretch.count) stretch = { from: at - count + 1, count };
  });
  const named = level !== null && (stretch.count / columns.length) * NARROW >= roomFor(level.name);

  const above = Math.max(0, ...drawn.map((column) => -(column?.from ?? 0)), ...tips.map((tip) => -tip.top), named ? GAP + TIP - line : 0);
  const below = Math.max(0, ...tips.map((tip) => tip.top + TIP - PLOT));
  const footWords: FootWord[] = Array.isArray(foot) ? foot : [{ says: columns[0]!.name, edge: 0 }, { says: columns[columns.length - 1]!.name, edge: columns.length }];
  const words = 'absolute flex h-[24px] items-center whitespace-nowrap rounded-control bg-ink px-[8px] text-small font-semibold text-panel';

  return (
    <div data-columns-chart>
      {unit ? <p aria-hidden className="mb-[4px] text-small text-ink-3">{unit}</p> : null}
      <div role="img" aria-label={label} className="pr-[48px]" style={{ paddingTop: above, paddingBottom: below + 24 }}>
        <div className="relative" style={{ height: PLOT }}>
          {marks.map((mark) => (
            <span key={mark}>
              <span data-gridline className={`absolute inset-x-0 h-px -translate-y-1/2 ${mark === 0 ? 'bg-line-strong' : 'bg-line'}`} style={{ top: y(mark) }} />
              <span data-scale className="absolute left-full -translate-y-1/2 whitespace-nowrap pl-[10px] text-small tabular-nums text-ink-3" style={{ top: y(mark) }}>{format(mark)}</span>
            </span>
          ))}
          {columns.map(({ name, value, tone, over, text }, at) => {
            const column = drawn[at];
            if (!column || !finite(value)) return null;
            const own = tone ?? (level && value > level.value ? 'past' : 'plain');
            const first = value === 0 ? 0 : Math.max(2, Math.abs(y(value) - nought));
            const second = over && value >= 0 && over.value > 0 ? Math.max(2, y(value) - column.end) : 0;
            const part = 'absolute left-1/2 w-[72%] max-w-[56px] -translate-x-1/2';
            return (
              <span key={`${name}-${at}`} data-column={name} className="absolute inset-y-0" style={{ left: `${at * slot}%`, width: `${slot}%` }}>
                {first > 0 ? <span data-tone={own} className={`${part} ${FILL[own]} ${column.standing ? (second > 0 ? '' : 'rounded-t-[3px]') : 'rounded-b-[3px]'}`} style={{ top: column.standing ? nought - first : nought, height: first }} /> : null}
                {over && second > 0 ? <span data-tone={over.tone} className={`${part} rounded-t-[3px] ${FILL[over.tone]}`} style={{ top: nought - first - second, height: second }} /> : null}
                {text ? (
                  <span data-column-text className="absolute inset-x-0 flex justify-center text-small font-semibold leading-[16px] tabular-nums text-ink" style={{ top: column.from }}>
                    <span className="whitespace-nowrap bg-panel px-[2px]">{text}</span>
                  </span>
                ) : null}
              </span>
            );
          })}
          {level ? <span data-column-level className="absolute inset-x-0 -translate-y-1/2 border-t-[1.5px] border-dashed border-ink" style={{ top: line }} /> : null}
          {level && named ? <span data-column-tip className={`${words} -translate-x-1/2`} style={{ left: `${(stretch.from + stretch.count / 2) * slot}%`, top: line - GAP - TIP }}>{level.name}</span> : null}
          {/* Leaning by its own share keeps the words over their column and inside the plot at every width. */}
          {tips.map(({ key, says, share, top: at }) => (
            <span key={key} data-column-tip className={words} style={{ left: `${share * 100}%`, top: at, transform: `translateX(-${share * 100}%)` }}>{says}</span>
          ))}
          {foot === 'each'
            ? columns.map(({ name }, at) => (
                <span key={`${name}-${at}`} data-foot-word className="absolute truncate text-center text-small text-ink-3" style={{ left: `${at * slot}%`, width: `${slot}%`, top: PLOT + below + 6 }}>{name}</span>
              ))
            : footWords.map(({ says, edge }) => (
                <span key={`${says}-${edge}`} data-foot-word className="absolute whitespace-nowrap text-small text-ink-3" style={{ left: `${edge * slot}%`, top: PLOT + below + 6, transform: `translateX(-${edge * slot}%)` }}>{says}</span>
              ))}
        </div>
      </div>
      {level && !named ? (
        <p aria-hidden data-column-level-name className="flex min-h-[24px] items-center gap-[6px] text-small text-ink-2">
          <span className="w-[16px] shrink-0 border-t-2 border-dashed border-ink" />
          {level.name}
        </p>
      ) : null}
    </div>
  );
}

/** What each colour in a `ColumnsChart` means, under it: a dot, a figure in bold where there is one, then the words ("26 years fell"). */
export function ColumnKeys({ keys, label }: { keys: Array<{ tone: ColumnTone; says: string; figure?: string }>; label: string }) {
  if (keys.length === 0) return null;
  return (
    <ul aria-label={label} className="flex flex-wrap gap-x-[12px] gap-y-[4px] text-small text-ink-2">
      {keys.map(({ tone, says, figure }) => (
        <li key={says} className="inline-flex min-h-[24px] items-center gap-[6px]">
          <span aria-hidden className={`h-[10px] w-[10px] shrink-0 rounded-full ${FILL[tone]}`} />
          <span>{figure ? <b className="font-semibold tabular-nums text-ink">{figure}</b> : null}{figure ? ' ' : null}{says}</span>
        </li>
      ))}
    </ul>
  );
}
