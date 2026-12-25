/**
 * A chart that names its own parts, as learn-lesson-visuals-1-9-c-v3.html draws a lesson's picture: the words sit
 * at the point they are about, so the idea reads before the text does. For a made-up picture that teaches a shape.
 * A chart of real figures needs its scale down the side: use `LinesChart`, `PriceChart` or `AgainstIndexChart`.
 */
import { FootDays, PinShape, type PinKind } from '@/components/ScreenKitCharts';

/** One line. `own` is ink, `up` is green, `dashed` is what the other line is read against, such as its average. */
export type MarkedLine = { points: number[]; look: 'own' | 'up' | 'dashed'; /** A dot where the line ends. */ end?: boolean; /** Holds each figure until the next place, then steps to it. */ steps?: boolean };

/**
 * Words on the picture. `at` is a place in the list of points; the words lean in from either edge so none is cut.
 * Words about a point take that point's real `value`, and `side` keeps them clear of the line. Words about a shaded
 * part, or a stretch of the line, may sit at any clear height.
 */
export type MarkedLabel = { says: string; at: number; value: number } & (
  | { /** Dark, over or under its point. */ look: 'tip'; side: 'over' | 'under' }
  | { /** Plain, just over its height unless `side` says under. */ look: 'plain'; side?: 'over' | 'under' }
);

/**
 * The part that matters, in a light colour: between the first line and a height or another line, or the whole height.
 * It slants from point to point, so it does not follow a line of `steps`.
 */
export type MarkedShade = { from: number; to: number; tone: 'positive' | 'negative'; /** A height to shade to. */ level?: number; /** Another line to shade to, by its place in `lines`. With neither, the whole height. */ line?: number };

const LINE = { own: 'stroke-ink', up: 'stroke-positive', dashed: 'stroke-ink-3' } as const;
const DOT = { own: 'bg-ink', up: 'bg-positive', dashed: 'bg-ink-3' } as const;
const SHADE = { positive: 'fill-positive', negative: 'fill-negative' } as const;

export function MarkedChart({ lines, top, bottom, grid = [], levels = [], shade, marks = [], labels = [], days, label }: {
  /** Every line has the same number of points, spread evenly across. The first is the one shaded. */
  lines: MarkedLine[];
  /** The figures at the top and the bottom edge. */
  top: number;
  bottom: number;
  /** Heights for the faint lines. */
  grid?: number[];
  /** Heights for the dashed lines, such as a floor and a ceiling. */
  levels?: number[];
  shade?: MarkedShade;
  /** Marks on the first line, by their place in its points. `value` is for a line of steps: the height just before the step. */
  marks?: Array<{ at: number; kind: PinKind; value?: number }>;
  /** Three at most: more than that is reading again. */
  labels?: MarkedLabel[];
  days: string[];
  /** What a screen reader hears for the whole picture: the words on it are silent. */
  label: string;
}) {
  const main = lines[0]?.points ?? [];
  if (main.length < 2) return null;
  const x = (at: number) => (at / (main.length - 1)) * 100;
  const y = (value: number) => ((top - value) / (top - bottom || 1)) * 100;
  const path = (points: number[], from = 0) => points.map((value, place) => `${place === 0 ? 'M' : 'L'}${x(from + place).toFixed(2)} ${y(value).toFixed(2)}`).join(' ');
  const stepped = (points: number[]) => points.map((value, place) => (place === 0 ? `M0 ${y(value).toFixed(2)}` : `H${x(place).toFixed(2)} V${y(value).toFixed(2)}`)).join(' ');
  const other = shade?.line === undefined ? undefined : lines[shade.line]?.points;
  const shaded = shade
    ? other
      ? `${path(main.slice(shade.from, shade.to + 1), shade.from)} ${other.slice(shade.from, shade.to + 1).map((value, place) => `L${x(shade.from + place).toFixed(2)} ${y(value).toFixed(2)}`).reverse().join(' ')} Z`
      : shade.level === undefined
      ? `M${x(shade.from)} 0 H${x(shade.to)} V100 H${x(shade.from)} Z`
      : `${path(main.slice(shade.from, shade.to + 1), shade.from)} L${x(shade.to)} ${y(shade.level)} L${x(shade.from)} ${y(shade.level)} Z`
    : null;
  /** Words near an edge line up with it, so they stay inside the picture on the narrowest phone. */
  const lean = (at: number) => (x(at) >= 75 ? { right: 0 } : x(at) <= 25 ? { left: 0 } : { left: `${x(at)}%`, transform: 'translateX(-50%)' });
  return (
    <div className="pb-[24px]">
      <div className="relative h-[150px]" data-marked-chart>
        <svg role="img" aria-label={label} viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible">
          {grid.map((value) => (
            <line key={value} x1="0" x2="100" y1={y(value)} y2={y(value)} className="stroke-line" strokeWidth={1} vectorEffect="non-scaling-stroke" />
          ))}
          {shaded && shade ? <path data-shade={shade.tone} d={shaded} className={SHADE[shade.tone]} opacity={0.16} /> : null}
          {levels.map((value) => (
            <line key={value} data-level={value} x1="0" x2="100" y1={y(value)} y2={y(value)} className="stroke-ink-3" strokeWidth={1.5} strokeDasharray="6 4" vectorEffect="non-scaling-stroke" />
          ))}
          {lines.map(({ points, look, steps }, place) => (
            <path key={place} data-line={look} d={steps ? stepped(points) : path(points)} fill="none" className={LINE[look]} strokeWidth={look === 'dashed' ? 1.5 : 2} strokeDasharray={look === 'dashed' ? '6 4' : undefined} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
          ))}
        </svg>
        {lines.map(({ points, look, end }, place) =>
          end ? <span key={place} aria-hidden className={`absolute h-[12px] w-[12px] -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-panel ${DOT[look]}`} style={{ left: '100%', top: `${y(points[points.length - 1]!)}%` }} /> : null,
        )}
        {marks.map(({ at, kind, value }) => (
          <span key={at} aria-hidden className="absolute -translate-x-1/2 -translate-y-1/2" style={{ left: `${x(at)}%`, top: `${y(value ?? main[at]!)}%` }}>
            <PinShape kind={kind} />
          </span>
        ))}
        {labels.map((words) => (
          <span
            key={words.says}
            aria-hidden
            data-marked-label
            className={`absolute whitespace-nowrap text-small ${words.look === 'tip' ? `rounded-control bg-ink px-[8px] py-[4px] font-semibold leading-[1.3] text-panel ${words.side === 'over' ? '-mt-[36px]' : 'mt-[12px]'}` : `${words.side === 'under' ? 'mt-[8px]' : '-mt-[22px]'} bg-panel px-[4px] leading-[18px] text-ink-2`}`}
            style={{ top: `${y(words.value)}%`, ...lean(words.at) }}
          >
            {words.says}
          </span>
        ))}
        <FootDays days={days} />
      </div>
    </div>
  );
}
