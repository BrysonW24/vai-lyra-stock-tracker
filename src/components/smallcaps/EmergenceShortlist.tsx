'use client';

import { useState } from 'react';
import { Landmark, Cpu, Wallet, Sparkles } from 'lucide-react';
import { TickerLogo } from '@/components/TickerLogo';
import { HelpDrawer, type HelpTerm } from '@/components/education/HelpDrawer';
import { ChainExplorer, type ChainVertical } from '@/components/smallcaps/ChainExplorer';
import { StoryDrawer } from '@/components/smallcaps/StoryDrawer';
import { captureInteraction } from '@/lib/twin/capture';
import {
  LIFECYCLE_ORDER,
  LIFECYCLE_LABEL,
  LIFECYCLE_BLURB,
  type LifecycleCandidate,
  type LifecycleStage,
  type UpsideEstimate,
  type UpsideTier,
} from '@/lib/small-cap-lifecycle';
import type { ValueChain, CompanyChainPosition } from '@/lib/value-chain';

interface EmergenceShortlistProps {
  shortlist: LifecycleCandidate[];
  /** Stage counts across the WHOLE small-cap universe (for the arc header). */
  distribution: Record<LifecycleStage, number>;
  /** Value chains for EVERY vertical, keyed by theme slug (the explorer switches between them). */
  chainsByTheme: Record<string, ValueChain>;
  /** Chip order + metadata for every vertical in the chain explorer. */
  verticals: ChainVertical[];
  /** Per-symbol chain position (its nodes across themes + raw materials), for the story drawer. */
  positionsBySymbol: Record<string, CompanyChainPosition>;
}

const STAGE_TONE: Record<LifecycleStage, string> = {
  concept: 'border-blue-info/40 bg-blue-tint text-blue-info',
  funded: 'border-pending/40 bg-pending/10 text-pending',
  contracted: 'border-positive/40 bg-positive-tint text-positive',
  scaling: 'border-accent-border bg-accent-tint text-accent',
  crowded: 'border-negative/40 bg-negative/10 text-negative-soft',
};

const HELP_TERMS: HelpTerm[] = [
  { term: 'Concept', what: 'Earliest stage - narrative and little hard evidence, no disclosed backing. Highest risk, highest optionality.' },
  { term: 'Funded', what: 'Government or big-tech money is behind it, but revenue evidence is still thin. The bet is on execution.' },
  { term: 'Contracted', what: 'Real contracts, awards or capacity on record. The thesis has left the slide deck.' },
  { term: 'Scaling', what: 'Evidence plus a turning technical - the market is starting to re-rate it.' },
  { term: 'Crowded', what: 'High evidence but the trade is obvious and crowded. Less edge left to capture - shown so you can tell early from late.' },
  { term: 'Government backing', what: 'A government contract or grant names the ticker, or a government body is the disclosed backer. Official spend often moves before consensus.' },
  { term: 'Big-tech backing', what: 'A hyperscaler / big-tech or big-AI player is funding or partnering with the name (from capital events or news-driven smart-money).' },
  { term: 'Smart money', what: 'A tracked institutional filer (13F) holds the name - a new, increased or held position counts as conviction. 13F data is delayed and long-only.' },
  { term: 'Emergence score', what: 'A deterministic 0-100 ranking that rewards EARLY + BACKED + REAL on a genuine bottleneck, and penalises crowding and hype. It is a research rank, never a buy signal.' },
  { term: 'Upside estimate', what: 'A deterministic MODEL ESTIMATE of the payoff shape from disclosed factors: a bear/base/bull re-rate multiple, a base-case upside %, and an asymmetry ratio (upside vs downside). It quantifies how asymmetric the thesis is - it is NOT a price target, a forecast, or a claim about actual returns, and no measured track record stands behind it yet.' },
];

function BackingBadges({ candidate }: { candidate: LifecycleCandidate }) {
  const b = candidate.backing;
  return (
    <>
      {b.government && (
        <span className="inline-flex items-center gap-1 rounded border border-blue-info/40 bg-blue-tint px-1 py-0.5 font-mono text-[9px] max-md:text-xs text-pending" title="Government contract, grant or backer on record">
          <Landmark size={9} /> Gov
        </span>
      )}
      {b.bigTech && (
        <span className="inline-flex items-center gap-1 rounded border border-accent-border bg-accent-tint px-1 py-0.5 font-mono text-[9px] max-md:text-xs text-accent" title="Hyperscaler / big-tech / big-AI capital or partnership">
          <Cpu size={9} /> Big-tech
        </span>
      )}
      {b.smartMoney && (
        <span className="inline-flex items-center gap-1 rounded border border-positive/40 bg-positive-tint px-1 py-0.5 font-mono text-[9px] max-md:text-xs text-positive" title="Tracked 13F institutional filer holds the name">
          <Wallet size={9} /> Smart money
        </span>
      )}
      {b.strength === 0 && (
        <span className="rounded border border-line-strong bg-panel px-1 py-0.5 font-mono text-[9px] max-md:text-xs text-ink-dim">No disclosed backing</span>
      )}
    </>
  );
}

function scoreTone(total: number): string {
  if (total >= 70) return 'text-positive';
  if (total >= 55) return 'text-accent';
  if (total >= 42) return 'text-ink-2';
  return 'text-negative-soft';
}

const UPSIDE_TIER_LABEL: Record<UpsideTier, string> = {
  lottery: 'Lottery',
  asymmetric: 'Asymmetric',
  balanced: 'Balanced',
  limited: 'Limited',
};

const UPSIDE_TONE: Record<UpsideTier, string> = {
  lottery: 'border-negative/40 bg-negative/10 text-negative-soft',
  asymmetric: 'border-positive/40 bg-positive-tint text-positive',
  balanced: 'border-accent-border bg-accent-tint text-accent',
  limited: 'border-line-strong bg-panel text-ink-3',
};

/** Compact model-estimated asymmetry badge: base-case upside % and the upside:downside ratio. */
function UpsideBadge({ upside }: { upside: UpsideEstimate }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded border px-1 py-0.5 font-mono text-[9px] max-md:text-xs ${UPSIDE_TONE[upside.tier]}`}
      title={`Model estimate of asymmetry (NOT a price target): bear ${upside.bearMultiple}x / base ${upside.baseMultiple}x / bull ${upside.bullMultiple}x. Downside ${upside.downsideRiskPct}%, asymmetry ${upside.asymmetryRatio}:1.`}
    >
      {UPSIDE_TIER_LABEL[upside.tier]} · +{Math.round(upside.impliedUpsidePct)}% base · {upside.asymmetryRatio}:1
    </span>
  );
}

/** The lifecycle arc - a horizontal maturity timeline with the universe count under each stage. */
function LifecycleArc({ distribution, active }: { distribution: Record<LifecycleStage, number>; active?: LifecycleStage }) {
  return (
    <div className="flex items-stretch gap-1">
      {LIFECYCLE_ORDER.map((stage, i) => (
        <div key={stage} className="flex min-w-0 flex-1 items-center gap-1">
          <div
            className={`min-w-0 flex-1 rounded-cell border px-0.5 py-1.5 text-center transition sm:px-1.5 ${STAGE_TONE[stage]} ${
              active === stage ? 'ring-1 ring-inset ring-current' : 'opacity-90'
            }`}
            title={LIFECYCLE_BLURB[stage]}
          >
            <p className="break-words font-mono text-[9px] max-md:text-xs uppercase leading-tight sm:tracking-[0.1em]">{LIFECYCLE_LABEL[stage]}</p>
            <p className="numeric font-mono text-sm font-semibold">{distribution[stage]}</p>
          </div>
          {i < LIFECYCLE_ORDER.length - 1 && <span className="hidden shrink-0 text-[10px] max-md:text-xs text-line-hair sm:inline">{'->'}</span>}
        </div>
      ))}
    </div>
  );
}

/**
 * Emergence Shortlist - the narrow "select, watch, invest" surface. Ranks early + backed small caps,
 * shows where each sits on the lifecycle arc and who is funding it, and lets you trace the selected
 * name end-to-end through its value chain back to raw materials. Research only.
 */
export function EmergenceShortlist({ shortlist, distribution, chainsByTheme, verticals, positionsBySymbol }: EmergenceShortlistProps) {
  const [selected, setSelected] = useState<string | null>(shortlist[0]?.symbol ?? null);
  const active = shortlist.find((c) => c.symbol === selected) ?? shortlist[0] ?? null;

  return (
    <div className="space-y-3">
      <section className="terminal-panel glass-hero rounded-panel p-3">
        <div className="flex items-center gap-2">
          <Sparkles size={16} className="text-positive" />
          <h2 className="text-sm font-semibold text-ink">Emergence shortlist</h2>
          <span className="ml-auto rounded border border-line-strong bg-panel px-1.5 py-0.5 font-mono text-[9px] max-md:text-xs text-ink-3">
            {shortlist.length} early + backed
          </span>
          <HelpDrawer
            title="How the shortlist is built"
            subtitle="Lifecycle stages, backing, and the emergence score"
            ariaLabel="How the emergence shortlist is built"
            intro="This is the deliberately narrow list: small and micro caps that are still EARLY in their theme's arc AND already backed by government or big-tech money, on a real supply-chain bottleneck. Here is what each label means."
            terms={HELP_TERMS}
            footnote="Everything here is a deterministic research rank built on disclosed evidence and backing. Small caps carry real liquidity and dilution risk. Nothing here is a buy or sell call. Research only."
          />
        </div>
        <p className="mt-1 max-w-2xl text-[11px] max-md:text-xs leading-relaxed text-ink-2">
          Catch them early: names still concept-to-contracted in an emerging market, already carrying government
          or big-tech capital and real evidence, ranked by the emergence engine. Select one to trace it end-to-end.
        </p>
        <p className="mt-1 max-w-2xl text-[10px] max-md:text-xs leading-snug text-ink-dim">
          The emergence score and upside tier are deterministic model estimates of shape, not price targets or a proven
          hit rate - no forward-return outcomes are tracked for these names yet. Research only.
        </p>

        <div className="mt-2.5">
          <p className="mb-1 text-[9px] max-md:text-xs font-semibold uppercase tracking-[0.14em] text-ink-3">
            Lifecycle arc - the whole small-cap universe by stage
          </p>
          <LifecycleArc distribution={distribution} active={active?.stage} />
        </div>
      </section>

      <div className="grid gap-3 lg:grid-cols-[minmax(0,340px)_1fr]">
        {/* Shortlist rows */}
        <section className="terminal-panel space-y-1.5 rounded-panel p-2.5">
          {shortlist.map((c) => {
            const isSel = c.symbol === active?.symbol;
            return (
              <button
                key={c.symbol}
                type="button"
                onClick={() => {
                  setSelected(c.symbol);
                  captureInteraction({ eventType: 'drawer_open', entityType: 'candidate', entityId: c.symbol, meta: { stage: c.stage } });
                }}
                className={`w-full rounded-cell border p-2 text-left transition max-md:min-h-11 ${
                  isSel ? 'border-positive bg-positive-tint' : 'border-line bg-panel-deep hover:bg-panel'
                }`}
              >
                <div className="flex items-center gap-2">
                  <TickerLogo symbol={c.symbol} companyName={c.name} size={14} />
                  <span className="shrink-0 font-mono text-[12px] font-semibold text-ink">{c.symbol}</span>
                  <span className="min-w-0 flex-1 md:truncate text-[10px] max-md:text-xs text-ink-3">{c.name}</span>
                  <span className={`numeric shrink-0 font-mono text-sm font-semibold ${scoreTone(c.emergence.total)}`}>
                    {c.emergence.total}
                  </span>
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-1">
                  <span className={`rounded border px-1.5 py-0.5 font-mono text-[9px] max-md:text-xs uppercase tracking-[0.1em] ${STAGE_TONE[c.stage]}`}>
                    {LIFECYCLE_LABEL[c.stage]}
                  </span>
                  <span className="rounded border border-line-strong bg-panel px-1 py-0.5 font-mono text-[9px] max-md:text-xs text-ink-3" title={c.themeName}>
                    {c.themeEmoji} {c.themeName}
                  </span>
                  <BackingBadges candidate={c} />
                  <UpsideBadge upside={c.upside} />
                </div>
              </button>
            );
          })}
          {shortlist.length === 0 && (
            <p className="p-2 text-[11px] max-md:text-xs text-ink-2">No early + backed names surfaced from the current data.</p>
          )}
        </section>

        {/* Dense story drawer + the all-verticals chain explorer, following the selected name */}
        <div className="space-y-3">
          {active ? (
            <StoryDrawer candidate={active} position={positionsBySymbol[active.symbol] ?? null} />
          ) : (
            <section className="terminal-panel rounded-panel p-3">
              <p className="text-[11px] max-md:text-xs text-ink-2">Select a name to see its story and trace its value chain.</p>
            </section>
          )}

          <ChainExplorer
            chains={chainsByTheme}
            verticals={verticals}
            followTheme={active?.theme}
            focusSymbol={active?.symbol}
          />
        </div>
      </div>
    </div>
  );
}
