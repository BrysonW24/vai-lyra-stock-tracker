import type { LessonPicture } from '@/lib/lessons';

/** The thumb's own box. It stretches to the tile's width, so lines keep their thickness and nothing round is drawn. */
const WIDE = 100;
const TALL = 40;
const LINES = ['stroke-series-1', 'stroke-series-2', 'stroke-series-3', 'stroke-series-4'];

/** Places figures between a low and a high on the thumb's height, with a little air above and under. */
const placer = (figures: number[]) => {
  const low = Math.min(...figures);
  const high = Math.max(...figures);
  return (value: number) => (high === low ? TALL / 2 : 4 + ((high - value) / (high - low)) * (TALL - 8));
};

function Line({ points, y, look }: { points: number[]; y: (value: number) => number; look: string }) {
  if (points.length < 2) return null;
  const d = points.map((value, at) => `${at === 0 ? 'M' : 'L'}${((at / (points.length - 1)) * WIDE).toFixed(1)} ${y(value).toFixed(1)}`).join(' ');
  return <path data-thumb="line" d={d} fill="none" className={look} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />;
}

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
          {level ? <line data-thumb="level" x1={0} x2={WIDE} y1={y(level.at).toFixed(1)} y2={y(level.at).toFixed(1)} className="stroke-ink-3" strokeWidth={1.5} strokeDasharray="4 3" vectorEffect="non-scaling-stroke" /> : null}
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
    case 'amounts':
      // The last amount is the one the lesson is about, in the accent as its own page draws it.
      return <Bars bars={picture.rows.map(({ value }, row) => ({ from: 0, width: Math.min(1, value / picture.of) * WIDE, look: row === picture.rows.length - 1 ? 'fill-accent' : 'fill-ink-3' }))} />;
    default: {
      // A kind added to the lessons needs its small drawing here: the type check stops without one.
      const missing: never = picture;
      return missing;
    }
  }
}

/**
 * A lesson's own picture, small and without its words, for a tile (learn-lessons-list-visual-v3.html). It reads the
 * same entry as the lesson's page, so the two always show the same shape. It has no scale because it teaches
 * nothing on its own, and a screen reader skips it: the tile's title says what it is.
 */
export function LessonThumb({ picture }: { picture: LessonPicture }) {
  return (
    <svg aria-hidden data-thumb-kind={picture.kind} viewBox={`0 0 ${WIDE} ${TALL}`} preserveAspectRatio="none" className="block h-[36px] w-full">
      <Drawn picture={picture} />
    </svg>
  );
}
