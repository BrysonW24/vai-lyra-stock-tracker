'use client';

import { Action, KeyValueLine, ListCard, Notice, PlainRow, ScoreChip } from '@/components/ScreenKit';
import { FactorMeters } from '@/components/ScreenKitCards';
import { DataUnavailable } from '@/components/DataUnavailable';
import { OpeningRow, PageHeader } from '@/components/ScreenKitForms';
import { HelpDrawer, type HelpTerm } from '@/components/education/HelpDrawer';
import { useState } from 'react';
import { ArrowUpRight, ChevronDown } from 'lucide-react';
import { TickerLogo } from '@/components/TickerLogo';
import { RESEARCH_AS_OF } from '@/lib/research-as-of';
import { writtenDay } from '@/lib/local-day';
import {
  ACTION_TONE,
  FILING_CAVEAT,
  SIZE_LABEL,
  themeStageLine,
  type CapitalEvent,
  type Investor,
  type InvestorAction,
  type ScoredCompany,
  type SupplyChainNode,
  type Theme,
  type ThemeMaturity,
  type ThemeResearchPlace,
  capitalAmount,
  capitalEventSource,
  capitalEventWords,
  crowdingWord,
  newsWord,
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
  /** True when today's scan could not be read: a company's momentum is then unavailable, not unmeasured. */
  scanFailed?: boolean;
}

/** What a manager's filing shows they did - past tense, so it never reads as a step for the reader. */
/**
 * What each stage word means, in the words the page shows under a theme's name (Early, Scaling, Mature).
 * The research's own word for the stage is one tap deeper, under More about the idea.
 */
const THEME_STAGES: HelpTerm[] = [
  { term: 'Early', what: 'The theme is taking shape: the first signs of adoption or investment are visible, and evidence is still limited.' },
  { term: 'Scaling', what: 'Evidence of adoption and investment is building.' },
  { term: 'Mature', what: 'Many investors already favour the theme, leaving it more exposed if sentiment turns.' },
  { term: 'Bubble risk', what: 'Expectations may have run ahead of the evidence.' },
  { term: 'Cooling', what: 'Interest and investment are slowing.' },
];

/** The research's own stage word as a label: "accelerating" as "Accelerating", "bubble-risk" as "Bubble risk". */
const researchStage = (maturity: ThemeMaturity) => maturity.charAt(0).toUpperCase() + maturity.slice(1).replace(/-/g, ' ');

/** What each score means, one sentence each. On the theme list's head until its render left the "?" off; here they sit by the six readings. */
const TERMS: HelpTerm[] = [
  { term: 'Confidence', what: 'How convincing the written case for a theme was, and the figure Highest score sorts the themes by.' },
  { term: 'Price momentum', what: 'How strongly prices and participation were building across the companies.' },
  { term: 'Capital going in', what: 'How much money was moving into the theme through funds, investment and deals.' },
  { term: 'Policy support', what: 'How much government funding or regulation helped the theme.' },
  { term: 'Room for small companies', what: 'How much of the opportunity was still open to smaller companies.', moduleId: 'market-cap' },
  { term: 'Crowding', what: 'How widely the same view was shared: Low at 40 or under, High at 70 or over, and Least crowded puts the lowest first.' },
  { term: 'News', what: 'How fast coverage of the theme was growing: Quiet at 40 or under, Rising at 70 or over.' },
  { term: 'Stage', what: 'Where the theme was in its development when the research was written.' },
  ...THEME_STAGES,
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

function SectionTitle({ title, meta }: { title: string; meta?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-2">
      <h2 className="text-xs font-semibold uppercase tracking-[0.14em] text-ink-title">{title}</h2>
      {meta ? <span className="font-mono text-xs uppercase tracking-[0.08em] text-ink-3">{meta}</span> : null}
    </div>
  );
}

/** Where to research the theme: outside links from the theme's own content, in the economy report's source-list look. */
export function ResearchPlaces({ places, bare = false }: {
  places: ThemeResearchPlace[];
  /** Inside a row that opens: the row names the block, so its heading is for a screen reader and the card is the row's. */
  bare?: boolean;
}) {
  if (places.length === 0) return null;
  return (
    <section className={bare ? '' : 'terminal-panel rounded-panel p-3'} aria-labelledby="theme-research-title">
      <div className={bare ? 'sr-only' : 'flex items-baseline justify-between gap-2'}>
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
 * Full theme dossier, as explore-themes.html opens a theme: the idea, the six readings, the bottlenecks,
 * the top companies (each opening to its full deterministic breakdown) and the way on to the supply map.
 * Why now, the falsifier, the supply chain, capital news, investor activity, the risks and the places to
 * read each wait one tap deeper in a row that opens. Research surface only - every number is a
 * deterministic ranking.
 */
/** "Q4 2025" for a period ending 2025-12-31. */
function quarterOf(periodEnd: string | undefined): string | null {
  const m = /^(\d{4})-(\d{2})/.exec(periodEnd ?? '');
  return m ? `Q${Math.ceil(Number(m[2]) / 3)} ${m[1]}` : null;
}

/** How many companies show before Show all, as the render keeps the list short. */
const TOP_COMPANIES = 5;

export function ThemeDossier({ theme, nodes, companies, events, investors: allInvestors, investorsFailed = false, filingsConnected = true, scanFailed = false }: ThemeDossierProps) {
  // Only managers whose filing is stored are shown, each with its quarter. A hand-typed list is never passed off as a filing.
  const investors = allInvestors.filter((i) => i.source === 'sec');
  const [openNode, setOpenNode] = useState<string | null>(null);
  const [openCompany, setOpenCompany] = useState<string | null>(null);
  const [allCompanies, setAllCompanies] = useState(false);

  const sortedNodes = [...nodes].sort((a, b) => a.layer - b.layer);
  const sortedEvents = [...events].sort((a, b) => b.date.localeCompare(a.date));
  const themeSymbols = new Set(companies.map((c) => c.symbol));
  const shownCompanies = allCompanies ? companies : companies.slice(0, TOP_COMPANIES);
  // What a company does, as the render's second line: its own words from the research, else the first link of the supply chain it sits on.
  const nodeName = (company: ScoredCompany) => company.whatItDoes ?? nodes.find((n) => n.id === company.nodes[0])?.name;

  const readings: { label: string; value: number; word?: string }[] = [
    { label: 'Price momentum', value: theme.momentum },
    { label: 'Capital going in', value: theme.capitalFlow },
    { label: 'Policy support', value: theme.policySupport },
    { label: 'Room for small companies', value: theme.smallCapOpportunity },
    { label: 'Crowding', value: theme.crowdingRisk, word: crowdingWord(theme.crowdingRisk) },
    { label: 'News', value: theme.newsVelocity, word: newsWord(theme.newsVelocity) },
  ];
  return (
    <div className="min-w-0 space-y-[12px]">
      {/* The render writes the stage into the sub ("Early · 16 companies"), in the same words as the theme list. */}
      <PageHeader title={theme.name} sub={themeStageLine(theme.maturity, companies.length)} backHref="/themes" />
      <section className="terminal-panel rounded-card p-[16px]">
        <h2 className="text-body font-semibold text-ink">The idea</h2>
        <p className="mt-1 text-sub text-ink-2">{theme.thesis}</p>
        <details>
          <summary className="min-h-11 cursor-pointer py-3 text-sub font-medium text-blue-info">More about the idea</summary>
          <p className="text-sub text-ink-2">{theme.thesisLong}</p>
          {/* One tap deeper, as the render leaves them off the opened theme: how sure the write-up is, the years it covers, and the research's own word for the stage. */}
          <div className="mt-2 space-y-1 text-sub">
            <KeyValueLine label="Confidence" value={`${theme.confidence} of 100`} />
            <KeyValueLine label="Years it covers" value={theme.horizon.replace('-', ' to ')} />
            <KeyValueLine label="Stage in the research" value={researchStage(theme.maturity)} />
          </div>
        </details>
      </section>
      {/* The render's card (.fac): each reading's name with its figure beside it, and a bar under them, one to a row. */}
      <section aria-label="How it scores" className="terminal-panel rounded-panel">
        <div className="flex items-center justify-between gap-3 px-[16px] pt-[12px]">
          <h2 className="text-body font-[650] text-ink">How it scores</h2>
          <HelpDrawer title="What the scores mean" ariaLabel="What the theme scores mean" terms={TERMS}
            intro={`These research scores run from 0 to 100 and were written up to ${RESEARCH_AS_OF}.`}
            footnote="Only the momentum part of a company score comes from the scanner." />
        </div>
        {/* Crowding and News read in words, as drawn; the bar keeps the level, in the kit's one colour, so Crowding is not drawn as a score. */}
        <FactorMeters label="The six readings" factors={readings.map(({ label, value, word }) => ({ name: label, reading: word ?? String(value), share: value / 100 }))} />
      </section>
      {theme.bottlenecks.length > 0 && (
        <ListCard title="Bottlenecks">
          {/* The render's row: the bottleneck's name in the row's own weight. The wait it draws beside each is not in the research, so none is shown. */}
          {theme.bottlenecks.map((name) => <PlainRow key={name} name={name} />)}
        </ListCard>
      )}

      {/* The render's rows: the logo, the ticker, the company and what it does, its score. The rest opens under it. */}
      <ListCard title="Top companies">
        {companies.length === 0 && <li className="py-3 text-sub text-ink-3">No companies mapped to this theme yet.</li>}
        {shownCompanies.map((company) => {
          const open = openCompany === company.symbol;
          const what = nodeName(company);
          return (
            <li key={company.symbol} className="border-b border-line last:border-b-0">
              <button
                type="button"
                onClick={() => setOpenCompany(open ? null : company.symbol)}
                aria-expanded={open}
                className="flex min-h-[52px] w-full items-center gap-[12px] py-[10px] text-left"
              >
                <TickerLogo symbol={company.symbol} companyName={company.name} size={36} drawn />
                <span className="flex min-w-0 flex-1 items-baseline gap-x-1.5 max-md:flex-wrap">
                  <span className="shrink-0 text-body font-semibold text-ink">{company.symbol}</span>
                  <span className="min-w-0 break-words text-xs text-ink-3 max-md:basis-full">{what ? `${company.name} · ${what}` : company.name}</span>
                </span>
                <ScoreChip score={company.score.total} />
              </button>
              {open && (
                <div className="mb-3 space-y-2 rounded-control bg-ground p-[12px]">
                  <div className="flex flex-wrap items-center gap-1">
                    <span className={`rounded border px-1.5 py-0.5 font-mono text-xs uppercase tracking-[0.08em] ${ACTION_TONE[company.score.action]}`}>
                      {company.score.action}
                    </span>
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
                        // A name the scan does not cover carries a stand-in 50 (world-radar), which is never drawn. Same words as Small Caps.
                        company.score.momentumMeasured
                          ? ['Momentum', company.score.momentum, 'text-ink-title']
                          : ['Momentum', scanFailed ? 'Data unavailable' : 'Not measured', 'text-ink-3'],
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
            </li>
          );
        })}
      </ListCard>
      {companies.length > shownCompanies.length && <Action quiet wide onClick={() => setAllCompanies(true)}>{`Show all ${companies.length}`}</Action>}

      <Action quiet wide href={`/supply-chain?theme=${theme.slug}`}>See who supplies whom</Action>

      {/* The render stops at See who supplies whom. The rest of the dossier waits one tap deeper, a row each. */}
      <ListCard label="More about this theme">
        <OpeningRow name="Why now">
          <p className="text-sub text-ink-2">{theme.whyNow}</p>
        </OpeningRow>
        <OpeningRow name="What would prove this wrong">
          <p className="text-sub text-ink-2">{theme.falsifier}</p>
        </OpeningRow>
        <OpeningRow name="Supply chain">
          <p className="pb-2 text-xs text-ink-3">Layer 1 is the demand end.</p>
          <div className="space-y-1.5">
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
        </OpeningRow>
        {/* Each event as the theme list writes it: what happened in words, who and when, then the story and its source. */}
        <OpeningRow name="Capital news">
          {sortedEvents.length === 0 && <p className="text-xs text-ink-3">No capital news tracked for this theme yet.</p>}
          <ul>
            {sortedEvents.map((event) => {
              const amount = capitalAmount(event.amountUsdM);
              const words = capitalEventWords(event);
              return (
                <li key={event.id} className="border-b border-line py-2 last:border-0">
                  <p className="text-sub font-semibold text-ink">{amount ? `${amount} ${words}` : `${words.charAt(0).toUpperCase()}${words.slice(1)}`}</p>
                  <p className="text-xs text-ink-3">{event.actor} · {writtenDay(event.date)}</p>
                  <p className="mt-1 text-sub text-ink-2">{event.summary}</p>
                  <p className="mt-1 text-xs text-ink-3">{capitalEventSource(event)}</p>
                </li>
              );
            })}
          </ul>
        </OpeningRow>
        <OpeningRow name="Investors in this theme">
          <div className="space-y-2">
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
                <section>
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
          </div>
        </OpeningRow>
        <OpeningRow name="Theme risks">
          <ul className="space-y-1">
            {theme.risks.map((r) => (
              <li key={r} className="text-sub text-ink-2">
                • {r}
              </li>
            ))}
          </ul>
        </OpeningRow>
        {/* Shown only when the theme carries a list of places to read. */}
        {(theme.research ?? []).length > 0 && (
          <OpeningRow name="Where to research this theme">
            <ResearchPlaces places={theme.research ?? []} bare />
          </OpeningRow>
        )}
      </ListCard>
    </div>
  );
}
