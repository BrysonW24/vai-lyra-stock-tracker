'use client';

import { Radar, Landmark, Cpu, Wallet, Building2, Gauge, TrendingUp, Layers } from 'lucide-react';
import { LocalTime } from '@/components/LocalTime';
import { TickerLogo } from '@/components/TickerLogo';
import { HelpDrawer, type HelpTerm } from '@/components/education/HelpDrawer';
import { SIGNAL_KIND_LABEL, type SignalConvergence, type SignalKind, type SignalDataPoint } from '@/lib/signal-intelligence';
import { captureInteraction } from '@/lib/twin/capture';

/**
 * Signal Intelligence Board - the "where attention belongs now" surface. Renders the deterministic
 * cross-signal convergence engine: names where multiple INDEPENDENT signals line up, ranked by
 * conviction, each expandable into the exact data points behind it. This is the reasoning-over-the-
 * multitude layer made visible - dense, compact, signal-first. Research only.
 */

interface SignalIntelligenceBoardProps {
  convergence: SignalConvergence[];
  stats: { entities: number; dataPoints: number; liveDataPoints: number; convergentEntities: number };
  generatedAt: string;
}

const KIND_ICON: Record<SignalKind, React.ReactNode> = {
  'gov-award': <Landmark size={10} className="text-pending" />,
  'capital-event': <Building2 size={10} className="text-pending" />,
  'big-tech-backing': <Cpu size={10} className="text-accent" />,
  institutional: <Wallet size={10} className="text-positive" />,
  bottleneck: <Gauge size={10} className="text-accent" />,
  momentum: <TrendingUp size={10} className="text-positive" />,
  lifecycle: <Layers size={10} className="text-pending" />,
};

const HELP_TERMS: HelpTerm[] = [
  { term: 'Convergence', what: 'When several INDEPENDENT signals (government backing, capital, institutional buying, bottleneck exposure, momentum) point at the same name in a window. Independent agreement is higher-conviction than one loud signal.' },
  { term: 'Conviction', what: 'A deterministic 0-100 score rewarding breadth (how many independent signal kinds align), the strength of the top data points, and disclosed backing. It is a research rank, never a buy signal.' },
  { term: 'Data point', what: 'One independent signal touching a name - a gov award, a capital commitment, a 13F move, a bottleneck, a momentum turn - scored by impact and recency.' },
  { term: 'Live vs sample', what: 'Live signals come from a real-time feed (the scanner today; more feeds as they wire in). Sample signals are curated illustrative data. The board shows which is which so you never mistake one for the other.' },
];

function ConvergenceBar({ score }: { score: number }) {
  const tone = score >= 55 ? 'bg-positive' : score >= 40 ? 'bg-accent' : 'bg-ink-dim';
  return (
    <span className="relative h-1.5 w-14 overflow-hidden rounded-full bg-panel">
      <span className={`absolute inset-y-0 left-0 rounded-full ${tone}`} style={{ width: `${score}%` }} />
    </span>
  );
}

function DataPointRow({ p }: { p: SignalDataPoint }) {
  return (
    <li className="flex items-start gap-1.5 text-[9px] max-md:text-xs leading-snug">
      <span className="mt-px shrink-0">{KIND_ICON[p.kind]}</span>
      <span className="min-w-0 flex-1">
        <span className="font-semibold text-ink-title">{p.headline}</span>
        <span className="text-ink-3"> - {p.detail}</span>
      </span>
      <span className="shrink-0 font-mono text-[8px] max-md:text-xs text-ink-dim">{p.date ?? '·'}</span>
      <span className={`shrink-0 rounded px-1 py-px font-mono text-[8px] max-md:text-xs ${p.freshness === 'live' ? 'bg-positive-tint text-positive' : 'bg-panel text-ink-dim'}`}>
        {p.freshness === 'live' ? 'live' : 'smpl'}
      </span>
      <span className="numeric w-5 shrink-0 text-right font-mono text-[9px] max-md:text-xs font-semibold text-ink-title">{p.score}</span>
    </li>
  );
}

export function SignalIntelligenceBoard({ convergence, stats, generatedAt }: SignalIntelligenceBoardProps) {
  const top = convergence.filter((c) => c.kinds.length >= 2).slice(0, 8);

  return (
    <section className="terminal-panel space-y-2.5 rounded-panel p-3">
      <div className="flex items-center gap-2">
        <Radar size={16} className="text-positive" />
        <h2 className="text-sm font-semibold text-ink">Signal intelligence</h2>
        <span
          className="ml-auto rounded border border-line-strong bg-panel px-1.5 py-0.5 font-mono text-[9px] max-md:text-xs text-ink-3"
        >
          {stats.dataPoints} signals · {stats.convergentEntities} converging
        </span>
        <HelpDrawer
          title="How signal intelligence works"
          subtitle="Cross-signal convergence, scored deterministically"
          ariaLabel="How signal intelligence works"
          intro="This board scans every independent signal across the universe and surfaces the names where several of them line up at once. Convergence of independent signals is the highest-conviction 'look here' event."
          terms={HELP_TERMS}
          footnote="Every score here is deterministic. The AI can explain a convergence but never invents one. Research only - nothing here is a buy or sell call."
        />
      </div>
      <p className="text-[10px] max-md:text-xs leading-snug text-ink-3">
        Worked out <LocalTime iso={generatedAt} />.
      </p>
      <p className="text-[10px] max-md:text-xs leading-snug text-ink-2">
        Where multiple independent signals line up right now - government backing, capital, institutional buying,
        supply-chain bottlenecks and turning momentum - ranked by conviction. The most effective data points, first.
      </p>
      <p className="text-[10px] max-md:text-xs leading-snug text-ink-dim">
        Conviction measures how strongly signals agree today - it is not a track record. No forward-return outcomes are
        recorded for convergence yet, so a high score has no proven hit rate behind it. Research only.
      </p>

      <div className="space-y-1.5">
        {top.map((c) => (
          <details
            key={c.entity}
            className="group overflow-hidden rounded-cell border border-line bg-panel-deep"
            onToggle={(e) => {
              if (e.currentTarget.open) {
                captureInteraction({ eventType: 'convergence_expand', entityType: 'convergence', entityId: c.entity });
              }
            }}
          >
            <summary className="flex cursor-pointer list-none items-center gap-2 px-2.5 py-2 transition hover:bg-panel max-md:min-h-11 max-md:flex-wrap">
              <TickerLogo symbol={c.entity} companyName={c.name} size={13} />
              <span className="shrink-0 font-mono text-[11px] font-semibold text-ink max-md:mr-auto max-md:text-xs">{c.entity}</span>
              {/* On a phone the sentence takes its own line under the name and score, whole. */}
              <span className="min-w-0 flex-1 text-[10px] text-ink-3 max-md:order-last max-md:basis-full max-md:text-xs md:line-clamp-1">{c.narrative}</span>
              <span className="hidden shrink-0 items-center gap-1 sm:flex">
                {c.kinds.map((k) => (
                  <span key={k} title={SIGNAL_KIND_LABEL[k]}>{KIND_ICON[k]}</span>
                ))}
              </span>
              <ConvergenceBar score={c.convergenceScore} />
              <span className="numeric w-6 shrink-0 text-right font-mono text-sm font-semibold text-ink">{c.convergenceScore}</span>
            </summary>
            <div className="border-t border-line px-2.5 py-2">
              <ul className="space-y-1">
                {c.points.map((p, i) => (
                  <DataPointRow key={`${p.kind}-${i}`} p={p} />
                ))}
              </ul>
            </div>
          </details>
        ))}
        {top.length === 0 && (
          <p className="p-2 text-[11px] max-md:text-xs text-ink-2">No multi-signal convergence in the current data window.</p>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2 border-t border-line pt-2 font-mono text-[9px] max-md:text-xs text-ink-dim">
        <span className="inline-flex items-center gap-1"><Landmark size={9} className="text-pending" /> gov</span>
        <span className="inline-flex items-center gap-1"><Cpu size={9} className="text-accent" /> big-tech</span>
        <span className="inline-flex items-center gap-1"><Wallet size={9} className="text-positive" /> institutional</span>
        <span className="inline-flex items-center gap-1"><Gauge size={9} className="text-accent" /> bottleneck</span>
        <span className="inline-flex items-center gap-1"><TrendingUp size={9} className="text-positive" /> momentum</span>
        <span className="ml-auto">{stats.liveDataPoints} live of {stats.dataPoints}</span>
      </div>
    </section>
  );
}
