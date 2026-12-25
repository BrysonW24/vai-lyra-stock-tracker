import { LineChart } from '@/components/ScreenKitCards';
import type { LessonPicture } from '@/lib/lessons';

/** A lesson's made-up picture, on its card and on Learn's first card, labelled so nobody takes it for a real share. */
export function LessonFigure({ picture }: { picture: LessonPicture }) {
  if ('series' in picture) {
    // A few named lines side by side, to compare which way each went at one chart's height.
    return (
      <figure role="group" aria-label={picture.label}>
        <div className="grid gap-3" style={{ gridTemplateColumns: `repeat(${picture.series.length}, minmax(0, 1fr))` }}>
          {picture.series.map((line) => (
            <div key={line.name} className="min-w-0">
              <span className="block text-xs text-ink-2">{line.name}</span>
              <LineChart values={line.values} label={`${line.name}, made up`} tone="range" />
            </div>
          ))}
        </div>
        <figcaption className="mt-[4px] text-xs text-ink-3">Made-up lines, not real markets</figcaption>
      </figure>
    );
  }
  return (
    <figure>
      <LineChart values={picture.values} label={picture.label} level={picture.level ?? null} />
      <figcaption className="mt-[4px] text-xs text-ink-3">Made-up shape, not a real {picture.of ?? 'share'}</figcaption>
    </figure>
  );
}
