'use client';

import { Bot, ShieldCheck, CheckCircle2, Activity, Sparkles, Calculator, TrendingUp } from 'lucide-react';

/** The lifecycle, made legible. Each step names its OWNER so the AI/code/you split is obvious. */
const HOW_IT_WORKS: Array<{ icon: typeof Bot; title: string; detail: string; owner: 'DATA' | 'AI' | 'CODE' | 'YOU' }> = [
  { icon: Activity, title: 'Signal', detail: 'A stock shows a momentum setup in the scanner.', owner: 'DATA' },
  { icon: Sparkles, title: 'AI explains', detail: 'Lyra gives a readiness verdict + reasons + citations. Never a buy/sell instruction.', owner: 'AI' },
  { icon: Calculator, title: 'Order built', detail: 'Deterministic code sets side, quantity and price. The AI is not in this path.', owner: 'CODE' },
  { icon: ShieldCheck, title: 'Risk gate', detail: '23 pre-trade checks. Live execution is hard-blocked, always.', owner: 'CODE' },
  { icon: CheckCircle2, title: 'You approve', detail: 'Nothing fills without your tap. You are the gate.', owner: 'YOU' },
  { icon: Bot, title: 'Practice fill', detail: 'Simulated at the real price + fee + currency cost + slippage. No broker. No real money.', owner: 'CODE' },
  { icon: TrendingUp, title: 'Tracked + analysed', detail: 'The fill becomes a position with live P/L you can review below.', owner: 'CODE' },
];

const OWNER_TONE: Record<string, string> = {
  DATA: 'text-ink-2 bg-panel border-line-strong',
  AI: 'text-pending bg-blue-tint border-pending/30',
  CODE: 'text-blue-info bg-blue-tint/60 border-blue-focus/40',
  YOU: 'text-accent bg-accent-tint/80 border-accent-border/60',
};

/** "What is this, and why?" - the collapsible lifecycle explainer. Pure presentational. */
export function HowItWorksPanel({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  return (
    <div className="terminal-panel rounded-panel p-3">
      <button type="button" onClick={onToggle} className="flex min-h-[44px] w-full items-center gap-2 text-left">
        <Sparkles size={13} className="text-pending" />
        <span className="text-xs font-semibold text-ink-title">What is this, and why?</span>
        <span className="ml-auto text-xs text-ink-dim">{open ? 'hide' : 'show'}</span>
      </button>
      {open && (
        <>
          <div className="mt-2 space-y-1 text-xs leading-relaxed text-ink-2">
            <p>Practice trading is pretend money at real prices, so you can build a track record <span className="text-ink-title">before any real money is involved</span>.</p>
            <p>&quot;Propose a practice trade&quot; opens a short ticket that asks no AI, and the risk checks run before it buys.</p>
            <p>The tour, and a link that names a company, go through every step below.</p>
            <p>What you buy becomes a position in your practice account, with its gain or loss.</p>
          </div>
          <ol className="mt-3 space-y-1.5">
            {HOW_IT_WORKS.map((step, i) => {
              const Icon = step.icon;
              return (
                <li key={step.title} className="flex items-start gap-2.5">
                  <span className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-cell border border-line bg-chrome text-pending">
                    <Icon size={13} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-semibold text-ink-title">{i + 1}. {step.title}</span>
                      <span className={`rounded-sm border px-1 py-px text-[8px] font-semibold ${OWNER_TONE[step.owner]}`}>{step.owner}</span>
                    </div>
                    <p className="text-xs leading-snug text-ink-3">{step.detail}</p>
                  </div>
                </li>
              );
            })}
          </ol>
        </>
      )}
    </div>
  );
}
