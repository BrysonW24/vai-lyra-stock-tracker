import Link from 'next/link';
import { AppShell } from '@/components/AppShell';
import { SampleNote } from '@/components/SampleNote';
import { SmallCapDiscovery } from '@/components/smallcaps/SmallCapDiscovery';
import { EmergenceShortlist } from '@/components/smallcaps/EmergenceShortlist';
import { SignalIntelligenceBoard } from '@/components/smallcaps/SignalIntelligenceBoard';
import { getDashboardData } from '@/lib/data';
import { buildSmallCapResearchBackend } from '@/lib/small-cap-research';
import { bucketSmallCaps, getThemes, scoreThemeCompanies } from '@/lib/world-radar';
import { buildEmergenceShortlist, buildLifecycleCandidates, stageDistribution } from '@/lib/small-cap-lifecycle';
import { traceThemeChain, companyChainPosition, type ValueChain, type CompanyChainPosition } from '@/lib/value-chain';
import { RESEARCH_AS_OF } from '@/lib/research-as-of';
import { buildSignalIntelligence } from '@/lib/signal-intelligence';

export const metadata = { title: 'Small Caps' };

export default async function SmallCapsPage() {
  const data = await getDashboardData();
  const momentumBySymbol = Object.fromEntries(data.signals.map((s) => [s.symbol, s.score]));

  // Flagship layer: lifecycle staging + backing + emergence shortlist, and the end-to-end value
  // chains - traced for EVERY vertical so the explorer can switch between them (the selected
  // shortlist name is focused client-side).
  const shortlist = buildEmergenceShortlist(momentumBySymbol, 8);
  const distribution = stageDistribution(buildLifecycleCandidates(momentumBySymbol));
  // Solo can retain authored scanner rows when a market read fails. Those scores must
  // never enter the board as market momentum.
  const marketMomentumBySymbol = Object.fromEntries(
    data.signals.filter((signal) => !signal.sample).map((signal) => [signal.symbol, signal.score]),
  );
  const intel = buildSignalIntelligence(marketMomentumBySymbol);
  const chainsByTheme: Record<string, ValueChain> = {};
  for (const theme of getThemes()) {
    const chain = traceThemeChain(theme.slug);
    if (chain && chain.tiers.length > 0) chainsByTheme[theme.slug] = chain;
  }
  const positionsBySymbol: Record<string, CompanyChainPosition> = {};
  for (const candidate of shortlist) {
    const position = companyChainPosition(candidate.symbol);
    if (position) positionsBySymbol[candidate.symbol] = position;
  }

  // Existing discovery layer (kept below the flagship).
  const scored = scoreThemeCompanies(undefined, momentumBySymbol).filter(
    (c) => c.sizeBucket === 'small' || c.sizeBucket === 'micro',
  );
  const buckets = bucketSmallCaps(scored);
  const themesBySlug = Object.fromEntries(getThemes().map((t) => [t.slug, { name: t.name, emoji: t.emoji }]));
  const research = buildSmallCapResearchBackend(data.signals);

  // The overarching vertical map: every theme with its tracked small/micro-cap count.
  const verticals = getThemes().map((t) => ({
    slug: t.slug,
    name: t.name,
    emoji: t.emoji,
    smallCaps: scored.filter((c) => c.theme === t.slug).length,
  }));

  return (
    <AppShell data={data}>
      <div className="space-y-4 pb-28 xl:pb-6">
        <SampleNote label="Written research, not a live feed">
          Backing, capital and supply-chain facts here were written up to {RESEARCH_AS_OF}. Only the momentum part of a score
          comes from the scanner.
        </SampleNote>
        <section className="terminal-panel glass-hero rounded-panel p-3">
          <h1 className="text-sm font-semibold text-ink">Small caps - catch the emerging markets early</h1>
          <p className="mt-1 max-w-3xl text-[11px] max-md:text-xs leading-relaxed text-ink-2">
            Find low-cap companies early across the verticals below, trace each one through its whole lifecycle -
            back to the raw materials that feed it and forward to the demand that pays for it - and surface the
            ones already carrying government and big-tech capital. Deterministic research only, never a buy or
            sell call.
          </p>
          <div className="mt-2 flex flex-wrap gap-1">
            {verticals.map((v) => (
              <Link
                key={v.slug}
                href={`/themes/${v.slug}`}
                className="inline-flex items-center gap-1 max-md:min-h-11 rounded-full border border-line-strong bg-panel px-2 py-0.5 font-mono text-[9px] max-md:text-xs text-ink-2 transition hover:border-line-hair hover:text-ink-title"
                title={`${v.name} - ${v.smallCaps} small caps tracked - open the theme dossier`}
              >
                <span aria-hidden>{v.emoji}</span> {v.name}
                <span className="text-ink-dim">{v.smallCaps}</span>
              </Link>
            ))}
          </div>
        </section>

        {/* Signal intelligence: convergence across written research and available market momentum. */}
        <SignalIntelligenceBoard convergence={intel.convergence} stats={intel.stats} generatedAt={intel.generatedAt} />

        {/* Flagship: the narrow select/watch/invest shortlist + end-to-end value-chain trace. */}
        <EmergenceShortlist
          shortlist={shortlist}
          distribution={distribution}
          chainsByTheme={chainsByTheme}
          verticals={verticals}
          positionsBySymbol={positionsBySymbol}
        />

        {/* Full discovery engine below the shortlist. */}
        <div className="space-y-1">
          <h2 className="text-[12px] font-semibold text-ink">Full discovery engine</h2>
          <p className="text-[10px] max-md:text-xs leading-snug text-ink-3">
            Every small and micro cap ranked by the deterministic opportunity engine, bucketed and theme-filterable.
          </p>
        </div>
        <SmallCapDiscovery buckets={buckets} themesBySlug={themesBySlug} research={research} />

        <p className="text-[10px] max-md:text-xs text-ink-dim">
          Research only - not financial advice. Scores are deterministic research rankings, not recommendations.
        </p>
      </div>
    </AppShell>
  );
}
