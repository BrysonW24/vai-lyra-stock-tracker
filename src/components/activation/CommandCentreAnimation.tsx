'use client';

import { useEffect, useState } from 'react';
import {
  ANIMATION_TIMING,
  prefersReducedMotion,
} from '@/lib/activation/animationTiming';
import {
  ACTIVATION_SCENES,
  SIGNAL_TABLE_ROWS,
} from '@/lib/activation/activationSteps';
import { STRONG_LIST_UNTESTED } from '@/lib/score-words';
import { ExampleNote } from './ExampleNote';
import { TickerLogo } from '@/components/TickerLogo';

interface CommandCentreAnimationProps {
  onComplete?: () => void;
}

/**
 * Scene 3: Act from the console - a one-screen preview of the real command centre:
 * one idea at a readable size: two tiles and the strongest signals. Staged reveal. (The markets
 * strip, intelligence carousel and alert card were dropped: five components in one card was the
 * "very squashed" report, board row 441.)
 */
export function CommandCentreAnimation({
  onComplete,
}: CommandCentreAnimationProps) {
  const reduced = prefersReducedMotion();
  const scene = ACTIVATION_SCENES.actConsole;
  const [panelsVisible, setPanelsVisible] = useState(reduced);
  const [tableVisible, setTableVisible] = useState(reduced);

  useEffect(() => {
    if (reduced) return;

    const panelsTimer = setTimeout(() => setPanelsVisible(true), ANIMATION_TIMING.scene3.panelsGlideDelay);
    const tableTimer = setTimeout(() => setTableVisible(true), ANIMATION_TIMING.scene3.tableSlideDelay);
    const completeTimer = onComplete
      ? setTimeout(onComplete, ANIMATION_TIMING.scene3.totalDuration)
      : undefined;

    return () => {
      clearTimeout(panelsTimer);
      clearTimeout(tableTimer);
      if (completeTimer) clearTimeout(completeTimer);
    };
  }, [onComplete, reduced]);

  return (
    <div className="mx-auto w-full max-w-3xl">
      {/* Header */}
      <div className="mb-2.5 text-center">
        <h2 className="mb-0.5 text-xl font-semibold text-ink md:text-2xl">{scene.title}</h2>
        <p className="text-xs text-ink-2 md:text-sm">{scene.description}</p>
      </div>

      <ExampleNote />

      {/* Two tiles, never more than two across: each heading and figure sits on one line. */}
      <div className="mb-3 grid grid-cols-2 gap-2">
        {[
          { title: 'Signal Radar', value: '8', metric: 'Active setups' },
          { title: 'Portfolio Risk', value: '$94K', metric: 'Exposure' },
        ].map((panel, i) => (
          <div
            key={panel.title}
            className={`terminal-panel min-w-0 rounded-cell px-3 py-2.5 transition-all duration-500 ${panelsVisible ? 'opacity-100' : 'opacity-0'}`}
            style={{ transform: panelsVisible ? 'translateY(0)' : 'translateY(10px)', transitionDelay: `${i * 70}ms` }}
          >
            <p className="whitespace-nowrap text-[11px] font-semibold uppercase tracking-[0.04em] text-ink-3">{panel.title}</p>
            <p className="mt-0.5 font-mono text-xl font-semibold text-ink">{panel.value}</p>
            <p className="truncate text-[11px] text-ink-3">{panel.metric}</p>
          </div>
        ))}
      </div>

      {/* Strongest signals: one row each, the status on the second line so nothing wraps. */}
      <div
        className={`terminal-panel overflow-hidden rounded-panel transition-all duration-500 ${tableVisible ? 'opacity-100' : 'opacity-0'}`}
        style={{ transform: tableVisible ? 'translateY(0)' : 'translateY(12px)' }}
      >
        <p className="bg-chrome px-3 py-1.5 font-mono text-[11px] uppercase text-ink-3">Strongest signals</p>
        <ul className="divide-y divide-line" data-testid="signal-rows">
          {SIGNAL_TABLE_ROWS.slice(0, 3).map((row, i) => (
            <li
              key={row.ticker}
              className="flex items-center gap-3 px-3 py-2"
              style={{ animation: tableVisible ? `tableRowSlide ${200 + i * 90}ms ease-out forwards` : 'none' }}
            >
              <TickerLogo symbol={row.ticker} size={20} />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-ink">{row.ticker}</p>
                <p className="truncate text-[11px] text-ink-2">{row.status}</p>
              </div>
              <p className="whitespace-nowrap font-mono text-sm text-ink">
                {row.score}{' '}
                <span className={row.delta > 0 ? 'text-positive' : 'text-negative'}>
                  {row.delta > 0 ? '+' : ''}{row.delta}
                </span>
              </p>
            </li>
          ))}
        </ul>
        <p className="border-t border-line px-3 py-2 text-xs text-ink-2">{STRONG_LIST_UNTESTED}</p>
      </div>

      <style jsx>{`
        @keyframes tableRowSlide {
          from {
            opacity: 0;
            transform: translateY(10px);
          }
          to {
            opacity: 1;
            transform: translateY(0);
          }
        }
      `}</style>
    </div>
  );
}
