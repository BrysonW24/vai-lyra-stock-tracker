'use client';

import { useRef, useState, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

export interface CarouselSlide {
  key: string;
  label: string;
  node: ReactNode;
  /** Lyra-palette accent so each panel reads as its own thing (Chart/Setup/Intel). */
  color?: 'blue' | 'amber' | 'green' | 'violet';
}

// Each tab carries its colour at all times so Chart / Setup / Intel are instantly distinguishable.
// The idle label is the full colour, not a faded one (55% read 2.3 to 1 in light and 3.4 in dark):
// the selected tab is marked by its fill and border. Colours are Lyra gradient stops.
const ACCENT: Record<string, { active: string; idle: string }> = {
  blue: { active: 'border-blue-deep bg-blue-tint text-pending', idle: 'border-line bg-panel text-pending hover:border-pending/60' },
  amber: { active: 'border-accent bg-accent-tint/80 text-accent', idle: 'border-line bg-panel text-accent hover:border-accent/60' },
  green: { active: 'border-positive bg-positive-tint text-positive', idle: 'border-line bg-panel text-positive hover:border-positive/60' },
  violet: { active: 'border-pending bg-pending/10 text-pending', idle: 'border-line bg-panel text-pending hover:border-pending/60' },
};
const DEFAULT_ACCENT = {
  active: 'border-accent bg-accent-tint/80 text-accent',
  idle: 'border-line-strong bg-panel text-ink-3 hover:border-line-hair hover:text-ink-title',
};

/**
 * Lightweight swipe carousel for a holdings-board panel. Slide 0 is the live
 * chart; later slides are the setup / intelligence dossier for the same ticker.
 *
 * Navigation: tappable labelled pills + prev/next chevrons + horizontal touch
 * swipe. Note: the chart slide is a third-party iframe that captures its own
 * touch events, so swipes that *start on the chart* won't register - the pills
 * and chevrons are the reliable cross-slide control; swipe works on the
 * dossier slides and the surrounding chrome.
 */
export function PanelCarousel({ slides }: { slides: CarouselSlide[] }) {
  const [index, setIndex] = useState(0);
  const startX = useRef<number | null>(null);
  const deltaX = useRef(0);

  const last = slides.length - 1;
  const go = (i: number) => setIndex(Math.max(0, Math.min(last, i)));

  function onTouchStart(event: React.TouchEvent) {
    startX.current = event.touches[0]?.clientX ?? null;
    deltaX.current = 0;
  }
  function onTouchMove(event: React.TouchEvent) {
    if (startX.current === null) return;
    deltaX.current = (event.touches[0]?.clientX ?? startX.current) - startX.current;
  }
  function onTouchEnd() {
    if (Math.abs(deltaX.current) > 40) go(index + (deltaX.current < 0 ? 1 : -1));
    startX.current = null;
    deltaX.current = 0;
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap gap-1">
          {slides.map((slide, i) => (
            <button
              key={slide.key}
              type="button"
              onClick={() => go(i)}
              aria-pressed={i === index}
              className={[
                // 44px tall on a phone and with touch, the compact 28px with a mouse from md up.
                'inline-flex min-h-11 items-center rounded-cell border px-2 py-0.5 font-mono text-xs uppercase tracking-[0.08em] transition md:min-h-7 md:[@media(pointer:coarse)]:min-h-11',
                (ACCENT[slide.color ?? ''] ?? DEFAULT_ACCENT)[i === index ? 'active' : 'idle'],
              ].join(' ')}
            >
              {slide.label}
            </button>
          ))}
        </div>
        <div className="flex shrink-0 gap-1">
          <button
            type="button"
            onClick={() => go(index - 1)}
            disabled={index === 0}
            aria-label="Previous panel"
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-cell border border-line-strong bg-panel p-1 md:min-h-7 md:min-w-7 md:[@media(pointer:coarse)]:min-h-11 md:[@media(pointer:coarse)]:min-w-11 text-ink-2 transition enabled:hover:text-ink disabled:opacity-30"
          >
            <ChevronLeft size={14} />
          </button>
          <button
            type="button"
            onClick={() => go(index + 1)}
            disabled={index === last}
            aria-label="Next panel"
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-cell border border-line-strong bg-panel p-1 md:min-h-7 md:min-w-7 md:[@media(pointer:coarse)]:min-h-11 md:[@media(pointer:coarse)]:min-w-11 text-ink-2 transition enabled:hover:text-ink disabled:opacity-30"
          >
            <ChevronRight size={14} />
          </button>
        </div>
      </div>

      <div className="overflow-hidden" onTouchStart={onTouchStart} onTouchMove={onTouchMove} onTouchEnd={onTouchEnd}>
        <div
          className="flex items-stretch transition-transform duration-300 ease-out"
          style={{ transform: `translateX(-${index * 100}%)` }}
        >
          {slides.map((slide) => (
            <div key={slide.key} className="w-full shrink-0" aria-hidden={slide.key !== slides[index].key}>
              {slide.node}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
