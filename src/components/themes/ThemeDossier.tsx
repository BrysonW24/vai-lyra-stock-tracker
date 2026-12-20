'use client';

import { Action, ListCard, Notice } from '@/components/ScreenKit';
import { DataUnavailable } from '@/components/DataUnavailable';
import { PageHeader } from '@/components/ScreenKitForms';
import { HelpDrawer, type HelpTerm } from '@/components/education/HelpDrawer';
import { useState } from 'react';
import { ArrowUpRight, ChevronDown } from 'lucide-react';
import { TickerLogo } from '@/components/TickerLogo';
import { RESEARCH_AS_OF } from '@/lib/research-as-of';
import {
  ACTION_TONE,
  FILING_CAVEAT,
  MATURITY_TONE,
  SIZE_LABEL,
  type CapitalEvent,
  type Investor,
  type InvestorAction,
  type ScoredCompany,
  type SupplyChainNode,
  type Theme,
  type ThemeResearchPlace,
  scoreTone,
} from '@/lib/world-radar';

interface ThemeDossierProps {
  theme: Theme;
  nodes: SupplyChainNode[];
  companies: ScoredCompany[];
  events: CapitalEvent[];
  investors: Investor[];
  /** True when the stored filings could not be read: the hand-typed list is then NOT shown in their place. */
  investorsFailed?: boolean;
  /** False on a site with no database: the filings are not connected, which is not the same as none naming this theme. */
  filingsConnected?: boolean;
}

/** What a manager's filing shows they did - past tense, so it never reads as a step for the reader. */
/** What each score means, one sentence each. On the theme list's head until its render left the "?" off; here they sit by the six readings. */
const TERMS: HelpTerm[] = [
  { term: 'Confidence', what: 'How convincing the written case for a theme was, and the figure Highest score sorts the themes by.' },
  { term: 'Price momentum', what: 'How strongly prices and participation were building across the companies.' },
  { term: 'Capital going in', what: 'How much money was moving into the theme through funds, investment and deals.' },
  { term: 'Policy support', what: 'How much government funding or regulation helped the theme.' },
  { term: 'Room for small companies', what: 'How much of the opportunity was still open to smaller companies.', moduleId: 'market-cap' },
  { term: 'Crowding', what: 'How widely the same view was shared: a higher score means more crowded, and Least crowded puts the lowest first.' },
  { term: 'News', what: 'How fast coverage of the theme was growing.' },
  { term: 'Stage', what: 'Where the theme was in its development when the research was written.' },
  { term: 'Bottlenecks', what: 'Inputs or suppliers that are hard to replace and could slow down the whole supply chain.' },
];

const MOVE_WORD: Record<InvestorAction, string> = { new: 'new', increase: 'added', hold: 'held', reduce: 'trimmed', exit: 'exited', sold_options: 'shares sold, options held', listed: 'listed' };

const MOVE_TONE: Record<InvestorAction, string> = {
  new: 'border-positive/40 bg-positive-tint text-positive',
  increase: 'border-positive/40 bg-positive-tint text-positive',
  reduce: 'border-accent-border bg-accent-tint text-accent',
  exit: 'border-negative/40 bg-negative/10 text-negative-soft',
  sold_options: 'border-accent-border bg-accent-tint text-accent',
  hold: 'border-line-hair bg-panel text-ink-2',
  listed: 'border-line-hair bg-panel text-ink-2',
};

function formatUsdM(amount?: number): string | null {
  if (amount === undefined) return null;
  if (amount >= 1000) return `US$${(amount / 1000).toFixed(1)}B`;
  return `US$${Math.round(amount)}M`;
}

function SectionTitle({ title, meta }: { title: string; meta?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-2">
      <h2 className="text-xs font-semibold uppercase tracking-[0.14em] text-ink-title">{title}</h2>
      {meta ? <span className="font-mono text-xs uppercase tracking-[0.08em] text-ink-3">{meta}</span> : null}
    </div>
  );
}

/** Where to research the theme: outside links from the theme's own content, in the economy report's source-list look. */
export function ResearchPlaces({ places }: { places: ThemeResearchPlace[] }) {
  if (places.length === 0) return null;
  return (
    <section className="terminal-panel rounded-panel p-3" aria-labelledby="theme-research-title">
      <div className="flex items-baseline justify-between gap-2">
        <h2 id="theme-research-title" className="text-xs font-semibold uppercase tracking-[0.14em] text-ink-title">Where to research this theme</h2>
        <span className="font-mono text-xs uppercase tracking-[0.08em] text-ink-3">{places.length}</span>
      </div>
      <p className="mt-1 text-xs leading-snug text-ink-3">Outside sources, free to read.</p>
      <p className="text-xs leading-snug text-ink-3">Places to read, not reasons to buy or sell.</p>
      <ul className="mt-2 space-y-2">
        {places.map((place) => (
          <li key={place.url} className="text-xs leading-snug text-ink-3">
            <a
              href={place.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-0.5 font-medium text-ink-2 underline-offset-2 hover:text-accent hover:underline min-h-11 md:min-h-7 md:[@media(pointer:coarse)]:min-h-11"
            >
              {place.name} <ArrowUpRight aria-hidden size={11} />
            </a>
            <p>{place.what}</p>
            <p>{place.limit}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}

function MiniBar({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <div className="rounded border border-line bg-panel p-1.5">
      <div className="flex items-center justify-between gap-1">
        <p className="text-xs uppercase tracking-[0.12em] text-ink-3">{label}</p>
        <p className="font-mono text-xs font-semibold" style={{ color }}>
          {value}
        </p>
      </div>
      <div className="mt-1 h-1 overflow-hidden rounded-full bg-line">
        <div className="h-full rounded-full" style={{ width: `${Math.max(0, Math.min(100, value))}%`, backgroundColor: color }} />
      </div>
    </div>
  );
}

function DetailBlock({ label, body, tone = 'text-ink-3' }: { label: string; body: string; tone?: string }) {
  return (
    <div>
      <p className={`text-xs font-semibold uppercase tracking-[0.12em] ${tone}`}>{label}</p>
      <p className="mt-0.5 text-xs leading-snug text-ink-title">{body}</p>
    </div>
  );
}

function RiskList({ risks }: { risks: string[] }) {
  return (
    <ul className="mt-0.5 space-y-0.5">
      {risks.map((r) => (
        <li key={r} className="text-xs leading-snug text-ink-2">
          • {r}
        </li>
      ))}
    </ul>
  );
}

/**
 * Full theme dossier - thesis, score strip, why-now vs falsifier, bottlenecks,
 * supply chain (layered accordion), ranked companies (accordion with the full
 * deterministic opportunity breakdown), capital events, tracked-investor activity
 * and risks. Research surface only - every number is a deterministic ranking.
 */
/** "Q4 2025" for a period ending 2025-12-31. */
function quarterOf(periodEnd: string | undefined): string | null {
  const m = /^(\d{4})-(\d{2})/.exec(periodEnd ?? '');
  return m ? `Q${Math.ceil(Number(m[2]) / 3)} ${m[1]}` : null;
}

export function ThemeDossier({ theme, nodes, companies, events, investors: allInvestors, investorsFailed = false, filingsConnected = true }: ThemeDossierProps) {
  // Only managers whose filing is stored are shown, each with its quarter. A hand-typed list is never passed off as a filing.
  const investors = allInvestors.filter((i) => i.source === 'sec');
  const [openNode, setOpenNode] = useState<string | null>(null);
  const [openCompany, setOpenCompany] = useState<string | null>(null);

  const sortedNodes = [...nodes].sort((a, b) => a.layer - b.layer);
  const sortedEvents = [...events].sort((a, b) => b.date.localeCompare(a.date));
  const themeSymbols = new Set(companies.map((c) => c.symbol));

  const scoreTiles = [
    { label: 'Price momentum', value: theme.momentum },
    { label: 'Capital going in', value: theme.capitalFlow },
    { label: 'Policy support', value: theme.policySupport },
    { label: 'Room for small companies', value: theme.smallCapOpportunity },
    { label: 'Crowding', value: theme.crowdingRisk, risk: true },
    { label: 'News', value: theme.newsVelocity },
  ];
  return (
    <div className="min-w-0 space-y-[12px]">
      <PageHeader title={theme.name} sub={`${companies.length} companies · ${theme.horizon}`} backHref="/themes" />
      <div className="flex flex-wrap items-center gap-2 text-xs text-ink-2">
        <span className={`rounded border px-2 py-1 capitalize ${MATURITY_TONE[theme.maturity]}`}>{theme.maturity}</span>
        <span>Confidence {theme.confidence}/100</span>
      </div>
      <p role="note" className="rounded-control bg-blue-tint px-3 py-2 text-xs text-ink-2">
        This dossier was written up to {RESEARCH_AS_OF}. Its scores run 0 to 100.
        <br />Only company momentum can come from the scanner.
      </p>
      <section className="terminal-panel rounded-card p-[16px]">
        <h2 className="text-body font-semibold text-ink">The idea</h2>
        <p className="mt-1 text-sub text-ink-2">{theme.thesis}</p>
        <details>
          <summary className="min-h-11 cursor-pointer py-3 text-sub font-medium text-blue-info">More about the idea</summary>
          <p className="text-sub text-ink-2">{theme.thesisLong}</p>
        </details>
      </section>
      <section className="terminal-panel grid grid-cols-2 gap-x-5 gap-y-2 rounded-card p-[16px] md:grid-cols-6">
        <div className="col-span-full flex items-center justify-between gap-3">
          <h2 className="text-body font-semibold text-ink">How it scores</h2>
          <HelpDrawer title="What the scores mean" ariaLabel="What the World Radar scores mean" terms={TERMS}
            intro={`These research scores run from 0 to 100 and were written up to ${RESEARCH_AS_OF}.`}
            footnote="Only the momentum part of a company score comes from the scanner." />
        </div>
        {scoreTiles.map((tile) => (
          <div key={tile.label} className="col-span-2 flex items-center gap-3 text-sub md:col-span-3">
            <span className="min-w-0 flex-1 break-words text-ink-2">{tile.label}</span>
            <span aria-hidden className="h-[6px] w-1/4 overflow-hidden rounded-full bg-well">
              <span className={`block h-full rounded-full ${tile.risk ? 'bg-ink-3' : 'bg-blue'}`} style={{ width: `${tile.value}%` }} />
            </span>
            <span className="w-8 text-right font-mono font-semibold text-ink">{tile.value}</span>
          </div>
        ))}
        <p className="col-span-full text-xs text-ink-3">Higher crowding means more people already share this view.</p>
      </section>
      {theme.bottlenecks.length > 0 && (
        <ListCard title="Bottlenecks">
          {theme.bottlenecks.map((name) => <li key={name} className="border-b border-line py-2 text-sub text-ink-2 last:border-0">{name}</li>)}
        </ListCard>
      )}

      {/* f) Companies */}
      <section className="terminal-panel rounded-panel p-3">
        <SectionTitle title="Top companies" meta={`${companies.length} ranked`} />
        <div className="mt-2 space-y-1.5">
          {companies.length === 0 && <p className="text-xs text-ink-3">No companies mapped to this theme yet.</p>}
          {companies.map((company) => {
            const open = openCompany === company.symbol;
            return (
              <div key={company.symbol} className="overflow-hidden rounded-cell border border-line bg-panel-deep">
                <button
                  type="button"
                  onClick={() => setOpenCompany(open ? null : company.symbol)}
                  aria-expanded={open}
                  className="flex w-full items-center justify-between gap-2 px-2.5 py-2 text-left transition hover:bg-panel max-md:min-h-11"
                >
                  <div className="flex min-w-0 items-center gap-1.5 max-md:flex-wrap">
                    <TickerLogo symbol={company.symbol} companyName={company.name} size={28} drawn />
                    <span className="shrink-0 font-mono text-xs font-semibold text-ink">{company.symbol}</span>
                    <span className="min-w-0 break-words text-sub text-ink-3 max-md:basis-full">{company.name}</span>
                    <span className="hidden shrink-0 rounded border border-line-strong bg-panel px-1.5 py-0.5 font-mono text-xs text-ink-2 sm:inline">
                      {SIZE_LABEL[company.sizeBucket]}
                    </span>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <span className={`font-mono text-sm font-semibold ${scoreTone(company.score.total)}`}>{company.score.total}</span>
                    <span className={`rounded border px-1.5 py-0.5 font-mono text-xs uppercase tracking-[0.08em] ${ACTION_TONE[company.score.action]}`}>
                      {company.score.action}
                    </span>
                    <ChevronDown size={14} className={`text-ink-3 transition-transform ${open ? 'rotate-180' : ''}`} />
                  </div>
                </button>
                {open && (
                  <div className="space-y-2 border-t border-line px-2.5 py-2">
                    <div className="flex flex-wrap items-center gap-1">
                      <span className="rounded border border-line-strong bg-panel px-1.5 py-0.5 font-mono text-xs text-ink-2">
                        {SIZE_LABEL[company.sizeBucket]}
                      </span>
                      <span className="rounded border border-line-strong bg-panel px-1.5 py-0.5 font-mono text-xs text-ink-2">
                        {company.exposure}
                      </span>
                      <span className="rounded border border-blue-info/40 bg-blue-tint px-1.5 py-0.5 font-mono text-xs text-blue-info">
                        {company.score.state}
                      </span>
                    </div>
                    <DetailBlock label="Why it matters" body={company.whyItMatters} tone="text-pending" />
                    <DetailBlock label="Evidence" body={company.evidenceSummary} tone="text-positive" />
                    <div className="grid grid-cols-2 gap-1 sm:grid-cols-4">
                      {(
                        [
                          ['Theme fit', company.score.themeFit, 'text-ink-title'],
                          ['Bottleneck', company.score.bottleneck, 'text-ink-title'],
                          ['Evidence', company.score.evidence, 'text-ink-title'],
                          ['Momentum', company.score.momentum, 'text-ink-title'],
                          ['Quality', company.score.financialQuality, 'text-ink-title'],
                          ['Capital', company.score.capitalFlow, 'text-ink-title'],
                          ['Liquidity', company.score.liquidity, 'text-ink-title'],
                          ['Penalty', -company.score.riskPenalty, 'text-negative-soft'],
                        ] as const
                      ).map(([label, value, tone]) => (
                        <div key={label} className="rounded border border-line bg-panel p-1.5">
                          <p className="text-xs uppercase tracking-[0.12em] text-ink-3">{label}</p>
                          <p className={`mt-0.5 font-mono text-xs font-semibold ${tone}`}>{value}</p>
                        </div>
                      ))}
                    </div>
                    {company.risks.length > 0 && (
                      <div>
                        <p className="text-xs font-semibold uppercase tracking-[0.12em] text-negative-soft">Risks</p>
                        <RiskList risks={company.risks} />
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      <Action quiet wide href={`/supply-chain?theme=${theme.slug}`}>See who supplies whom</Action>
      {/* c) Why now + falsifier */}
      <section className="grid gap-1.5 sm:grid-cols-2">
        <div className="terminal-panel rounded-panel p-2.5">
          <p className="text-xs font-semibold uppercase tracking-[0.12em] text-positive">Why now</p>
          <p className="mt-1 text-xs leading-snug text-ink-title">{theme.whyNow}</p>
        </div>
        <div className="terminal-panel rounded-panel border border-negative/40 p-2.5">
          <p className="text-xs font-semibold uppercase tracking-[0.12em] text-negative-soft">What would prove this wrong</p>
          <p className="mt-1 text-xs leading-snug text-ink-title">{theme.falsifier}</p>
        </div>
      </section>

      {/* e) Supply chain */}
      <section className="terminal-panel rounded-panel p-3">
        <SectionTitle title="Supply chain" meta={`${sortedNodes.length} nodes · layer 1 = demand end`} />
        <div className="mt-2 space-y-1.5">
          {sortedNodes.length === 0 && <p className="text-xs text-ink-3">No supply-chain nodes mapped for this theme yet.</p>}
          {sortedNodes.map((node) => {
            const open = openNode === node.id;
            return (
              <div key={node.id} className="overflow-hidden rounded-cell border border-line bg-panel-deep">
                <button
                  type="button"
                  onClick={() => setOpenNode(open ? null : node.id)}
                  aria-expanded={open}
                  className="flex w-full items-center justify-between gap-2 px-2.5 py-2 text-left transition hover:bg-panel max-md:min-h-11"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full border border-blue-deep bg-blue-tint font-mono text-xs font-semibold text-pending">
                      {node.layer}
                    </span>
                    <div className="min-w-0">
                      <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                        <p className="text-[12px] font-semibold text-ink">{node.name}</p>
                        {node.bottleneck >= 70 && (
                          <span className="shrink-0 rounded border border-accent-border bg-accent-tint px-1.5 py-0.5 font-mono text-xs uppercase tracking-[0.08em] text-accent">
                            Bottleneck
                          </span>
                        )}
                      </div>
                      {!open && <p className="text-xs text-ink-3">{node.description}</p>}
                    </div>
                  </div>
                  <ChevronDown size={14} className={`shrink-0 text-ink-3 transition-transform ${open ? 'rotate-180' : ''}`} />
                </button>
                {open && (
                  <div className="space-y-2 border-t border-line px-2.5 py-2">
                    <p className="text-xs leading-snug text-ink-3">{node.description}</p>
                    <DetailBlock label="Why it matters" body={node.whyItMatters} tone="text-pending" />
                    <div className="grid gap-1.5 sm:grid-cols-3">
                      <MiniBar label="Scarcity" value={node.scarcity} color="var(--lyra-blue-info)" />
                      <MiniBar label="Bottleneck" value={node.bottleneck} color="var(--lyra-accent)" />
                      <MiniBar label="Pricing power" value={node.pricingPower} color="var(--lyra-positive)" />
                    </div>
                    {node.commodities.length > 0 && (
                      <div>
                        <p className="text-xs font-semibold uppercase tracking-[0.12em] text-ink-3">Commodities</p>
                        <div className="mt-1 flex flex-wrap gap-1">
                          {node.commodities.map((c) => (
                            <span key={c} className="rounded border border-line-strong bg-panel px-1.5 py-0.5 font-mono text-xs text-ink-2">
                              {c}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                    {node.risks.length > 0 && (
                      <div>
                        <p className="text-xs font-semibold uppercase tracking-[0.12em] text-negative-soft">Risks</p>
                        <RiskList risks={node.risks} />
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* g) Capital events */}
      <section className="terminal-panel rounded-panel p-3">
        <SectionTitle title="Capital events" meta={`${sortedEvents.length} tracked · newest first`} />
        <div className="mt-2 space-y-1.5">
          {sortedEvents.length === 0 && <p className="text-xs text-ink-3">No capital events tracked for this theme yet.</p>}
          {sortedEvents.map((event) => {
            const amount = formatUsdM(event.amountUsdM);
            return (
              <div key={event.id} className="rounded-cell border border-line bg-panel-deep p-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-mono text-xs text-ink-3">{event.date}</span>
                  <span className="rounded border border-blue-info/40 bg-blue-tint px-1.5 py-0.5 font-mono text-xs uppercase tracking-[0.08em] text-blue-info">
                    {event.type}
                  </span>
                  <span className="min-w-0 font-mono text-xs text-ink-title">
                    {event.actor}
                    {event.beneficiary ? ` -> ${event.beneficiary}` : ''}
                  </span>
                  {amount && <span className="ml-auto shrink-0 font-mono text-xs font-semibold text-positive">{amount}</span>}
                </div>
                <p className="mt-1 text-xs leading-snug text-ink-2">{event.summary}</p>
                <p className="mt-1 text-xs text-ink-3">{event.sourceName}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* h) Investor activity */}
      {investorsFailed && (
        <DataUnavailable what="the investor filings" />
      )}
      {!investorsFailed && !filingsConnected && (
        <Notice kind="info" headline="Filings are not connected on this site." lines={['Investor activity appears here once they are.']} />
      )}
      {!investorsFailed && filingsConnected && investors.length === 0 && (
        <Notice kind="info" headline="No stored filing names this theme's companies yet." lines={['Investor activity appears here when one does.']} />
      )}
      {!investorsFailed && filingsConnected && investors.length > 0 && (
        <>
          <section className="terminal-panel rounded-panel p-3">
            <SectionTitle title="Investor activity" meta={`${investors.length} tracked managers`} />
            <div className="mt-2 space-y-1.5">
              {investors.map((investor) => {
                const moves = investor.moves.filter((m) => themeSymbols.has(m.symbol));
                if (moves.length === 0) return null;
                return (
                  <div key={investor.id} className="rounded-cell border border-line bg-panel-deep p-2">
                    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                      <p className="text-xs font-semibold text-ink">{investor.firm}</p>
                      <p className="min-w-0 text-xs text-ink-3">{investor.name}</p>
                      <p className="ml-auto shrink-0 font-mono text-xs uppercase tracking-[0.08em] text-ink-3">
                        {investor.filingType} · {quarterOf(investor.periodEnd) ?? investor.filingDate}
                      </p>
                      {moves.some((m) => m.action === 'new' || m.action === 'increase') && (
                        <p className="basis-full text-xs text-ink-3">
                          {investor.comparedWithPeriod
                            ? `New and added are against ${quarterOf(investor.comparedWithPeriod) ?? 'its previous filing'}.`
                            : 'New and added are against its previous filing.'}
                        </p>
                      )}
                    </div>
                    <div className="mt-1 flex flex-wrap gap-1">
                      {moves.map((move) => (
                        <span
                          key={`${investor.id}-${move.symbol}`}
                          className={`rounded border px-1.5 py-0.5 font-mono text-xs ${MOVE_TONE[move.action]}`}
                        >
                          {move.symbol} · {MOVE_WORD[move.action]}
                          {move.weightPct !== undefined ? ` · ${move.weightPct}%` : ''}
                        </span>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
          <p className="text-xs leading-snug text-ink-3">{FILING_CAVEAT}</p>
          <p className="text-xs leading-snug text-ink-3">Each manager&apos;s stored filing holds its 15 largest positions, so a name that is not listed may still be held.</p>
        </>
      )}

      {/* i) Risks */}
      <section className="terminal-panel rounded-panel p-3">
        <SectionTitle title="Theme risks" meta={`${theme.risks.length}`} />
        <ul className="mt-2 space-y-1">
          {theme.risks.map((r) => (
            <li key={r} className="text-xs leading-snug text-ink-2">
              • {r}
            </li>
          ))}
        </ul>
      </section>

      {/* j) Where to research this theme: shown only when the theme carries a list */}
      <ResearchPlaces places={theme.research ?? []} />
    </div>
  );
}
