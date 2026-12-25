'use client';

import { useState } from 'react';
import { Pause, Play } from 'lucide-react';

/** One tape's pause state. Put `paused || undefined` on the tape as `data-paused`; the CSS holds the track still. */
export function useTapePause() {
  const [paused, setPaused] = useState(false);
  return { paused, toggle: () => setPaused((was) => !was) };
}

/**
 * The pause control at the right end of a moving tape. A 44px target, so it works on a phone where
 * there is no hover. Left out under reduced motion, where the tape does not move at all.
 */
export function TapePause({ name, paused, onToggle, className = '' }: { name: string; paused: boolean; onToggle: () => void; /** Where a tape stands still by its own rule and has no button. */ className?: string }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={paused}
      aria-label={paused ? `Play the ${name} tape` : `Pause the ${name} tape`}
      className={`grid h-11 w-11 shrink-0 place-items-center border-l border-line text-ink-3 transition hover:text-ink motion-reduce:hidden ${className}`}
    >
      {paused ? <Play size={14} aria-hidden /> : <Pause size={14} aria-hidden />}
    </button>
  );
}
