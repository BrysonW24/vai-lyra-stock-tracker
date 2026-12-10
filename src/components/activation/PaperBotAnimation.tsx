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

const TRADE_JOURNAL = [
  { ticker: 'NVDA', side: 'BUY', pnl: '+$340', pnlPct: '+2.8%', status: 'Open', positive: true },
  { ticker: 'MSFT', side: 'BUY', pnl: '+$118', pnlPct: '+1.1%', status: 'Open', positive: true },
  { ticker: 'META', side: 'BUY', pnl: '-$62', pnlPct: '-0.6%', status: 'Closed', positive: false },
];

/**
 * Scene 4: Trade on paper, before it counts.
 * Staged reveal: header → bot proposal card → approve button → journal rows → live bot teaser.
 * Matches the visual language of the other activation scenes (terminal-panel, brand palette).
 */
export function PaperBotAnimation({ onComplete }: PaperBotAnimationProps) {
  const reduced = prefersReducedMotion();
  const scene = ACTIVATION_SCENES.paperBot;

  // Staged reveal: 0 → header | 1 → proposal card | 2 → approve glow | 3 → journal | 4 → teaser
  const [stage, setStage] = useState(reduced ? 4 : 0);

  useEffect(() => {
    if (reduced) {
      onComplete?.();
      return;
    }
    const t1 = setTimeout(() => setStage(1), 300);
    const t2 = setTimeout(() => setStage(2), 1200);
    const t3 = setTimeout(() => setStage(3), 2200);
    const t4 = setTimeout(() => setStage(4), 3100);
    return () => { clearTimeout(t1); clearTimeout(t2); clearTimeout(t3); clearTimeout(t4); };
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
            Needs approval
          </span>
        </div>

        {/* Proposal body */}
        <div className="p-3">
          <div className="mb-2 flex items-baseline gap-3">
            <span className="rounded border border-positive/50 bg-positive-tint px-2 py-0.5 font-mono text-xs font-bold text-positive">
              {BOT_PROPOSAL.side}
            </span>
            <span className="text-sm font-semibold text-ink">{BOT_PROPOSAL.ticker}</span>
            <span className="font-mono text-xs text-ink-2">{BOT_PROPOSAL.shares} shares @ ${BOT_PROPOSAL.price.toFixed(2)}</span>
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

          {/* Approve / reject buttons */}
          <div
            className="flex gap-2 transition-all duration-500"
            style={{ opacity: stage >= 2 ? 1 : 0, transform: stage >= 2 ? 'translateY(0)' : 'translateY(6px)' }}
          >
            <div
              className="flex-1 rounded-cell border border-positive/50 bg-positive-tint px-3 py-2 text-center font-mono text-xs font-semibold text-positive transition-all duration-300"
              style={{
                boxShadow: stage >= 2 ? '0 0 18px -4px rgba(67,209,139,0.45)' : 'none',
              }}
            >
              ✓ Approve fill
            </div>
            <div className="rounded-cell border border-line-strong bg-panel px-3 py-2 text-center font-mono text-xs text-ink-dim">
              ✕ Skip
            </div>
          </div>
          <p className="mt-1.5 text-center font-mono text-[11px] text-ink-dim">
            Paper only · no real money · you stay in control
          </p>
        </div>
      </div>

      {/* Trade journal mini-table */}
      <div
        className="terminal-panel overflow-hidden rounded-panel transition-all duration-500"
        style={{ opacity: stage >= 3 ? 1 : 0, transform: stage >= 3 ? 'translateY(0)' : 'translateY(10px)' }}
      >
        <div className="border-b border-line bg-chrome px-3 py-1.5">
          <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-3">Paper journal</p>
        </div>
        <ul className="divide-y divide-line">
          {TRADE_JOURNAL.map((row, i) => (
            <li
              key={row.ticker}
              className="flex items-center gap-3 px-3 py-2"
              style={{
                opacity: stage >= 3 ? 1 : 0,
                transform: stage >= 3 ? 'translateY(0)' : 'translateY(8px)',
                transition: `opacity 400ms ease ${i * 120}ms, transform 400ms ease ${i * 120}ms`,
              }}
            >
              <span className="w-12 font-mono text-xs font-semibold text-ink">{row.ticker}</span>
              <span className="rounded border border-positive/25 bg-positive-tint px-1.5 py-0.5 font-mono text-[11px] text-positive">{row.side}</span>
              <span className={`ml-auto whitespace-nowrap font-mono text-xs font-semibold ${row.positive ? 'text-positive' : 'text-negative'}`}>
                {row.pnl} <span className="text-[11px] font-normal">{row.pnlPct}</span>
              </span>
              <span className="w-14 text-right font-mono text-[11px] text-ink-dim">{row.status}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
