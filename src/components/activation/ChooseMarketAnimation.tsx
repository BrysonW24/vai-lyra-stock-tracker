'use client';

import { useEffect } from 'react';
import {
  ANIMATION_TIMING,
  prefersReducedMotion,
  sceneOneChipDelay,
} from '@/lib/activation/animationTiming';
import {
  ACTIVATION_SCENES,
  PORTFOLIO_EXAMPLE,
  WATCHLIST_EXAMPLE,
} from '@/lib/activation/activationSteps';
import { AnimatedTickerChip } from './AnimatedTickerChip';

interface ChooseMarketAnimationProps {
  onComplete?: () => void;
}

/**
 * Scene 1: Choose your market
 * Fade-in search box, glide ticker chips into Portfolio and Watchlist cards,
 * subtle pulsing radar rings behind. ~2.8s total.
 *
 * Reduced motion: static cards with chips listed.
 */
export function ChooseMarketAnimation({
  onComplete,
}: ChooseMarketAnimationProps) {
  const reduced = prefersReducedMotion();
  const scene = ACTIVATION_SCENES.chooseMarket;
  const entrance = ANIMATION_TIMING.scene1.entrance;
  // Row 480: the entrance is CSS from first paint (see `lyra-rise` in globals.css), so nothing waits
  // on JS; reduced motion shows it all at once.
  const rise = (delay: number) => ({ animationDelay: `${delay}ms`, animationDuration: `${entrance.duration}ms` });

  useEffect(() => {
    if (reduced) return;

    const completeTimer = onComplete
      ? setTimeout(
          onComplete,
          ANIMATION_TIMING.scene1.totalDuration
        )
      : undefined;

    return () => {
      if (completeTimer) clearTimeout(completeTimer);
    };
  }, [onComplete, reduced]);

  return (
    <div className="w-full max-w-2xl mx-auto">
      {/* Header */}
      <div className="text-center mb-8">
        <h2 className="text-2xl md:text-3xl font-semibold text-ink mb-2">
          {scene.title}
        </h2>
        <p className="text-sm md:text-base text-ink-2">{scene.description}</p>
      </div>

      {/* Search Box */}
      <div
        className="mb-8 lyra-rise"
        style={rise(entrance.searchDelay)}
      >
        <div className="terminal-panel px-4 py-3 rounded-panel">
          <input
            type="text"
            placeholder="Search tickers, e.g. NVDA, AMD, MSFT..."
            className="w-full bg-transparent text-ink placeholder-ink-3 text-sm font-mono focus:outline-none"
            disabled
          />
        </div>
      </div>

      {/* Portfolio and Watchlist Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Portfolio Card */}
        <div
          className="terminal-panel rounded-panel px-4 py-4 lyra-rise"
          style={rise(entrance.cardsDelay)}
        >
          <div className="flex items-center justify-between mb-4">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-ink-3">
              Portfolio
            </p>
            <span className="inline-flex items-center justify-center w-5 h-5 rounded border border-line-strong text-[11px] text-blue-focus font-mono">
              {PORTFOLIO_EXAMPLE.length}
            </span>
          </div>
          <div className="space-y-2">
            {PORTFOLIO_EXAMPLE.map((symbol, i) => (
              <AnimatedTickerChip
                key={symbol}
                symbol={symbol}
                delay={sceneOneChipDelay(i)}
                duration={entrance.duration}
                reduced={reduced}
              />
            ))}
          </div>
        </div>

        {/* Watchlist Card */}
        <div
          className="terminal-panel rounded-panel px-4 py-4 lyra-rise"
          style={rise(entrance.cardsDelay)}
        >
          <div className="flex items-center justify-between mb-4">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-ink-3">
              Watchlist
            </p>
            <span className="inline-flex items-center justify-center w-5 h-5 rounded border border-line-strong text-[11px] text-positive font-mono">
              {WATCHLIST_EXAMPLE.length}
            </span>
          </div>
          <div className="space-y-2">
            {WATCHLIST_EXAMPLE.map((symbol, i) => (
              <AnimatedTickerChip
                key={symbol}
                symbol={symbol}
                delay={sceneOneChipDelay(PORTFOLIO_EXAMPLE.length + i)}
                duration={entrance.duration}
                reduced={reduced}
              />
            ))}
          </div>
        </div>
      </div>

      {/* Background Radar Rings (subtle pulsing) */}
      <div className="absolute inset-0 flex items-center justify-center pointer-events-none overflow-hidden opacity-10 -z-10">
        <svg
          className="w-96 h-96"
          viewBox="0 0 200 200"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          {[1, 2, 3, 4].map((i) => (
            <circle
              key={i}
              cx="100"
              cy="100"
              r={40 + i * 30}
              stroke="var(--lyra-blue-focus)"
              strokeOpacity="0.5"
              strokeWidth="1"
              style={{
                animation: `radarPulse 2s ease-in-out infinite`,
                animationDelay: `${i * 200}ms`,
              }}
            />
          ))}
        </svg>
        <style jsx>{`
          @keyframes radarPulse {
            0% {
              opacity: 0;
            }
            50% {
              opacity: 1;
            }
            100% {
              opacity: 0;
            }
          }
        `}</style>
      </div>
    </div>
  );
}
