'use client';

import { TickerLogo } from '@/components/TickerLogo';

interface AnimatedTickerChipProps {
  symbol: string;
  delay: number;
  duration: number;
  reduced?: boolean;
}

/**
 * AnimatedTickerChip: A ticker badge that glides into view from the left.
 * Uses CSS transform + transition for smooth entry animation.
 */
export function AnimatedTickerChip({
  symbol,
  delay,
  duration,
  reduced = false,
}: AnimatedTickerChipProps) {
  // Row 480: a CSS entrance from first paint (no JS timer), so the chip is solid by delay + duration
  // however slowly the page hydrates. `lyra-rise` is switched off for reduced motion in globals.css.
  return (
    <div
      className={`inline-flex items-center gap-2 px-3 py-2 rounded border border-line-strong terminal-panel-soft ${reduced ? '' : 'lyra-rise'}`}
      style={reduced ? undefined : { animationDelay: `${delay}ms`, animationDuration: `${duration}ms` }}
    >
      <TickerLogo symbol={symbol} size={16} />
      <span className="text-xs font-semibold text-ink">{symbol}</span>
    </div>
  );
}
