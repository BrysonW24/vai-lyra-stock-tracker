import { LESSON_TILES, type TileInk, type TilePart } from '@/lib/lesson-tiles';
import { lessonPicture, type Lesson, type LessonPicture } from '@/lib/lessons';

/** The thumb's own box. It stretches to the tile's width, so lines keep their thickness and nothing round is drawn. */
const WIDE = 100;
const TALL = 40;
const LINES = ['stroke-series-1', 'stroke-series-2', 'stroke-series-3', 'stroke-series-4'];
/** The same colours the lesson's own page gives each look and tone. */
const MARKED = { own: 'stroke-ink', up: 'stroke-positive', dashed: 'stroke-ink-3' } as const;
const SHADE = { positive: 'fill-positive', negative: 'fill-negative' } as const;
const AMOUNT = { quiet: 'fill-ink-3', accent: 'fill-accent', positive: 'fill-positive', negative: 'fill-negative' } as const;

/** Places figures between a low and a high on the thumb's height, with a little air above and under. */
const placer = (figures: number[]) => {
  const low = Math.min(...figures);
  const high = Math.max(...figures);
  return (value: number) => (high === low ? TALL / 2 : 4 + ((high - value) / (high - low)) * (TALL - 8));
};

function Line({ points, y, look, dashed = false }: { points: number[]; y: (value: number) => number; look: string; dashed?: boolean }) {
  if (points.length < 2) return null;
  const d = points.map((value, at) => `${at === 0 ? 'M' : 'L'}${((at / (points.length - 1)) * WIDE).toFixed(1)} ${y(value).toFixed(1)}`).join(' ');
  return <path data-thumb="line" d={d} fill="none" className={look} strokeWidth={dashed ? 1.5 : 2} strokeDasharray={dashed ? '4 3' : undefined} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />;
}

/** A dashed height across the whole thumb. */
const Level = ({ at }: { at: number }) => <line data-thumb="level" x1={0} x2={WIDE} y1={at.toFixed(1)} y2={at.toFixed(1)} className="stroke-ink-3" strokeWidth={1.5} strokeDasharray="4 3" vectorEffect="non-scaling-stroke" />;

/** One flat bar a row, sharing the thumb's height between them. */
function Bars({ bars }: { bars: Array<{ from: number; width: number; look: string }> }) {
  const room = TALL / bars.length;
  const thick = Math.min(6, room * 0.6);
  return bars.map(({ from, width, look }, row) => (
    <rect key={row} data-thumb="bar" x={from.toFixed(1)} width={Math.max(2, width).toFixed(1)} y={(room * row + (room - thick) / 2).toFixed(1)} height={thick.toFixed(1)} className={look} />
  ));
}

function Drawn({ picture }: { picture: LessonPicture }) {
  switch (picture.kind) {
    case 'line':
      return <Line points={picture.points} y={placer(picture.points)} look="stroke-ink" />;
    case 'lines': {
      const { lines, level } = picture;
      const y = placer([...lines.flatMap((line) => line.points), ...(level ? [level.at] : [])]);
      return (
        <>
          {level ? <Level at={y(level.at)} /> : null}
          {lines.map((line, slot) => <Line key={line.name} points={line.points} y={y} look={LINES[slot] ?? 'stroke-ink-3'} />)}
        </>
      );
    }
    case 'moves': {
      const most = Math.max(...picture.rows.map(({ value }) => Math.abs(value))) || 1;
      return (
        <>
          <Bars
            bars={picture.rows.map(({ value }) => {
              const width = (Math.abs(value) / most) * (WIDE / 2 - 4);
              return { from: value < 0 ? WIDE / 2 - width : WIDE / 2, width, look: value < 0 ? 'fill-negative' : 'fill-positive' };
            })}
          />
          <line x1={WIDE / 2} x2={WIDE / 2} y1={0} y2={TALL} className="stroke-line-strong" strokeWidth={1} vectorEffect="non-scaling-stroke" />
        </>
      );
    }
    case 'amounts': {
      const { mark, rows, of } = picture;
      const at = mark ? ((mark.at / of) * WIDE).toFixed(1) : null;
      return (
        <>
          {/* With no colour of its own, the last amount is the one the lesson is about, as its page draws it. */}
          <Bars bars={rows.map(({ value, tone }, row) => ({ from: 0, width: Math.min(1, value / of) * WIDE, look: AMOUNT[tone ?? (row === rows.length - 1 ? 'accent' : 'quiet')] }))} />
          {at ? <line data-thumb="mark" x1={at} x2={at} y1={0} y2={TALL} className="stroke-ink" strokeWidth={2} vectorEffect="non-scaling-stroke" /> : null}
        </>
      );
    }
    case 'marked': {
      const { lines, top, bottom, levels = [], shade } = picture;
      const main = lines[0]?.points ?? [];
      const y = (value: number) => ((top - value) / (top - bottom || 1)) * TALL;
      const x = (at: number) => ((at / Math.max(1, main.length - 1)) * WIDE).toFixed(1);
      // Between the first line and a height, or the whole height, as the lesson's own page shades it.
      const shaded = !shade
        ? null
        : shade.level === undefined
          ? `M${x(shade.from)} 0 H${x(shade.to)} V${TALL} H${x(shade.from)} Z`
          : `M${main.slice(shade.from, shade.to + 1).map((value, place) => `${x(shade.from + place)} ${y(value).toFixed(1)}`).join(' L')} L${x(shade.to)} ${y(shade.level).toFixed(1)} L${x(shade.from)} ${y(shade.level).toFixed(1)} Z`;
      return (
        <>
          {shaded && shade ? <path data-thumb="shade" d={shaded} className={SHADE[shade.tone]} opacity={0.16} /> : null}
          {levels.map((value) => <Level key={value} at={y(value)} />)}
          {lines.map(({ points, look }, place) => <Line key={place} points={points} y={y} look={MARKED[look]} dashed={look === 'dashed'} />)}
        </>
      );
    }
    case 'payoff':
    case 'sketch':
    case 'band':
      // Too busy to shrink: a lesson with one has a tile of its own in lesson-tiles.ts, and a test holds it to that.
      return null;
    default: {
      // A new kind of picture needs its small drawing here: this line stops the type check until it has one.
      const missing: never = picture;
      return missing;
    }
  }
}

const STROKE: Record<TileInk, string> = {
  ink: 'stroke-ink', quiet: 'stroke-ink-3', rule: 'stroke-line-strong', one: 'stroke-series-1', two: 'stroke-series-2',
  accent: 'stroke-accent', positive: 'stroke-positive', negative: 'stroke-negative', panel: 'stroke-panel', well: 'stroke-well',
};
const FILL: Record<TileInk, string> = {
  ink: 'fill-ink', quiet: 'fill-ink-3', rule: 'fill-line-strong', one: 'fill-series-1', two: 'fill-series-2',
  accent: 'fill-accent', positive: 'fill-positive', negative: 'fill-negative', panel: 'fill-panel', well: 'fill-well',
};

function Mark({ part }: { part: TilePart }) {
  if ('line' in part) return <polyline points={part.line} fill="none" className={STROKE[part.ink]} strokeWidth={part.thick ?? 1} strokeDasharray={part.dash} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />;
  if ('area' in part) return <polygon points={part.area} className={FILL[part.ink]} fillOpacity={part.faint} />;
  if ('dot' in part) return <circle cx={part.dot[0]} cy={part.dot[1]} r={3} className={part.hollow ? `fill-panel ${STROKE[part.ink]}` : FILL[part.ink]} strokeWidth={part.hollow ? 2 : undefined} />;
  const [x, y, width, height] = part.box;
  return <rect x={x} y={y} width={width} height={height} className={FILL[part.ink]} fillOpacity={part.faint} />;
}

const BOX = 'block h-[36px] w-full';

/**
 * A lesson's picture for its tile, small and without words (learn-lessons-list-visual-d-v3.html): the shape drawn for
 * its tile where it has one, else the same picture its own page shows. It has no scale because it teaches nothing on
 * its own, and a screen reader skips it: the tile's title says what it is.
 */
export function LessonThumb({ lesson }: { lesson: Pick<Lesson, 'id' | 'cards'> }) {
  const tile = LESSON_TILES[lesson.id];
  if (tile) {
    return (
      <svg aria-hidden data-thumb-kind="tile" viewBox={tile.stretch ? `0 0 ${WIDE} ${TALL}` : '0 0 120 36'} preserveAspectRatio={tile.stretch ? 'none' : 'xMidYMid meet'} className={BOX}>
        {tile.parts.map((part, place) => <Mark key={place} part={part} />)}
      </svg>
    );
  }
  const picture = lessonPicture(lesson);
  if (!picture) return null;
  return (
    <svg aria-hidden data-thumb-kind={picture.kind} viewBox={`0 0 ${WIDE} ${TALL}`} preserveAspectRatio="none" className={BOX}>
      <Drawn picture={picture} />
    </svg>
  );
}
