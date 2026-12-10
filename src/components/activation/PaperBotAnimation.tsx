'use client';

import { useEffect, useState } from 'react';
import { prefersReducedMotion } from '@/lib/activation/animationTiming';
import { ACTIVATION_SCENES } from '@/lib/activation/activationSteps';
import { ExampleNote } from './ExampleNote';

interface PaperBotAnimationProps {
  onComplete?: () => void;
}

// Sample bot proposal card shown in the animation
const BOT_PROPOSAL = {
  ticker: 'AMD',
  side: 'BUY',
  shares: 12,
  price: 172.40,
  reason: 'RSI 46↑ recovering from oversold. MACD histogram improving. Score 82, +9 this scan.',
  risk: '$2,068.80',
  stopLoss: '$162.00',
};

/**
 * Scene 4: Trade on paper, before it counts.
 * Staged reveal: header → the bot's proposal → the line saying the choice is yours.
 * Matches the visual language of the other activation scenes (terminal-panel, brand palette).
 *
 * One card, and it reads as a proposal (audit V5-010). It used to lead with a green BUY tag and a
 * glowing green "Approve fill" that looked like a button and was not one, above a journal of made-up
 * gains that fell under the fixed footer at 320.
 */
export function PaperBotAnimation({ onComplete }: PaperBotAnimationProps) {
  const reduced = prefersReducedMotion();
  const scene = ACTIVATION_SCENES.paperBot;

  // Staged reveal: 0 → header | 1 → proposal card | 2 → whose choice it is
  const [stage, setStage] = useState(reduced ? 2 : 0);

  useEffect(() => {
    if (reduced) {
      onComplete?.();
      return;
    }
    const t1 = setTimeout(() => setStage(1), 300);
    const t2 = setTimeout(() => setStage(2), 1200);
    return () => { clearTimeout(t1); clearTimeout(t2); };
  }, [reduced, onComplete]);

  return (
    <div className="mx-auto w-full max-w-3xl px-1">
      {/* Title */}
      <div className="mb-3 text-center">
        <h2 className="mb-0.5 text-xl font-semibold text-ink md:text-2xl">{scene.title}</h2>
        <p className="text-xs text-ink-2 md:text-sm">{scene.description}</p>
      </div>

      <ExampleNote />

      {/* Bot proposal card */}
      <div
        className="terminal-panel mb-2 overflow-hidden rounded-panel border border-pending/30 transition-all duration-500"
        style={{ opacity: stage >= 1 ? 1 : 0, transform: stage >= 1 ? 'translateY(0)' : 'translateY(12px)' }}
      >
        {/* Card header */}
        <div className="flex items-center justify-between border-b border-line bg-chrome px-3 py-2">
          <div className="flex items-center gap-2">
            <span className="grid h-5 w-5 place-items-center rounded border border-pending/40 bg-blue-tint text-pending">
              <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="10"/><path d="M12 8v4l3 3"/>
              </svg>
            </span>
            <span className="whitespace-nowrap text-[11px] font-semibold uppercase tracking-[0.1em] text-pending">Paper bot</span>
          </div>
          <span className="whitespace-nowrap rounded-full border border-pending/30 bg-blue-tint px-2 py-0.5 font-mono text-[11px] text-pending">
            Proposed
          </span>
        </div>

        {/* Proposal body */}
        <div className="p-3">
          <div className="mb-2 flex items-baseline gap-3">
            <span className="text-sm font-semibold text-ink">{BOT_PROPOSAL.ticker}</span>
            <span className="font-mono text-xs text-ink-2">{BOT_PROPOSAL.shares} shares @ ${BOT_PROPOSAL.price.toFixed(2)}</span>
            <span className="rounded border border-line-strong px-1.5 py-0.5 font-mono text-[11px] text-ink-2">{BOT_PROPOSAL.side}</span>
          </div>

          <p className="mb-2.5 font-mono text-[11px] leading-relaxed text-ink-3">{BOT_PROPOSAL.reason}</p>

          <div className="mb-3 grid grid-cols-2 gap-2">
            <div className="rounded-cell border border-line bg-panel-deep px-2.5 py-1.5">
              <p className="text-[11px] uppercase tracking-[0.12em] text-ink-dim">Notional</p>
              <p className="mt-0.5 font-mono text-sm font-semibold text-ink">{BOT_PROPOSAL.risk}</p>
            </div>
            <div className="rounded-cell border border-line bg-panel-deep px-2.5 py-1.5">
              <p className="text-[11px] uppercase tracking-[0.12em] text-ink-dim">Stop loss</p>
              <p className="mt-0.5 font-mono text-sm font-semibold text-negative-soft">{BOT_PROPOSAL.stopLoss}</p>
            </div>
          </div>

          {/* Whose choice it is, in words. Nothing here is a control, so nothing is drawn as one. */}
          <p
            className="rounded-cell border border-line-strong px-3 py-2 text-center text-sm text-ink transition-all duration-500"
            style={{ opacity: stage >= 2 ? 1 : 0, transform: stage >= 2 ? 'translateY(0)' : 'translateY(6px)' }}
          >
            In the app you approve each proposal or skip it.
          </p>
          <p className="mt-1.5 text-center font-mono text-[11px] text-ink-dim">
            Paper only · no real money · you stay in control
          </p>
        </div>
      </div>
    </div>
  );
}
