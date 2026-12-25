'use client';

/**
 * The frame for a chart drawn in true pixels, for one with words or dots among its marks: kit-charts-lyra-draw-1-v3.html's
 * movers strip, map of two measures and rank lines. The kit's other charts stretch a 100 by 100 box to the card, which
 * would stretch a dot or a letter with it. Here the drawing is handed the width it has and is drawn again when that
 * changes, so 12px words are 12px at every width. The frame has its full height before the width is known, so nothing
 * under it moves. It draws nothing itself: each chart comes with the screen that uses it.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';

export function PixelChart({ height, label, children }: {
  height: number;
  /** What a screen reader hears for the chart. The words inside it are not read out one by one. */
  label: string;
  /** Draws the marks for a width in pixels, inside an `svg` as wide and as high as the frame. Text is 12px in ink-3 unless it says otherwise; a path or a polyline says `fill="none"` itself. */
  children: (width: number) => ReactNode;
}) {
  const frame = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const box = frame.current;
    if (!box) return;
    const read = () => setWidth(Math.floor(box.getBoundingClientRect().width));
    read();
    if (typeof ResizeObserver === 'undefined') return;
    const watch = new ResizeObserver(read);
    watch.observe(box);
    return () => watch.disconnect();
  }, []);
  return (
    <div ref={frame} data-pixel-chart className="relative w-full min-w-0" style={{ height }}>
      {/* Laid over the frame, so an old width never holds the card open while it narrows. */}
      <svg role="img" aria-label={label} width={width} height={height} viewBox={`0 0 ${width} ${height}`} className="absolute left-0 top-0 fill-ink-3 text-small tabular-nums">
        {width > 0 ? children(width) : null}
      </svg>
    </div>
  );
}
