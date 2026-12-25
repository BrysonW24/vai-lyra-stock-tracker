import { AppShell } from '@/components/AppShell';
import { SourceLine } from '@/components/ScreenKit';
import { ThemeDossier } from '@/components/themes/ThemeDossier';
import { TwinCaptureBeacon } from '@/components/twin/TwinCaptureBeacon';
import { getDashboardData } from '@/lib/data';
import { env } from '@/lib/env';
import { getInvestorsRead } from '@/lib/investor-filings';
import { RESEARCH_AS_OF } from '@/lib/research-as-of';
import { noScoreFrom } from '@/lib/no-score';
import { knownScores } from '@/lib/score-words';
import { scanBehind } from '@/lib/small-caps-view';
import { getCapitalEvents, getNodesForTheme, scoreThemeCompanies, type Theme } from '@/lib/world-radar';
import { tickerPagesFor } from './ticker-pages';

/**
 * Lyra's own research on a theme: the idea, the six readings, the companies and their scores. It is the whole
 * page of a theme with no facts file, and "The longer idea" of one that has.
 */
export async function DossierPage({ theme, backHref }: { theme: Theme; backHref?: string }) {
  const { slug } = theme;
  const data = await getDashboardData();
  const momentumBySymbol = knownScores(data.signals.filter((s) => !s.sample));

  const nodes = getNodesForTheme(slug);
  const companies = scoreThemeCompanies(slug, momentumBySymbol);
  const scan = scanBehind(companies, data.signals);
  const events = getCapitalEvents(slug);
  const tickerPages = await tickerPagesFor(companies.map(({ symbol }) => symbol), data);
  const noScores = Object.fromEntries(companies.flatMap(({ symbol }) => {
    const noScore = noScoreFrom(data.latestRun, symbol);
    return noScore ? [[symbol, noScore] as const] : [];
  }));
  const themeSymbols = new Set(companies.map((c) => c.symbol));
  // The stored filings, not the hand-typed list. A failed read says so; it never falls back to typed moves.
  const read = await getInvestorsRead();
  const investors = read.investors.filter((investor) => investor.moves.some((move) => themeSymbols.has(move.symbol)));

  return (
    <AppShell data={data}>
      <div className="space-y-3 pb-28 xl:pb-6">
        <TwinCaptureBeacon eventType="theme_open" entityType="theme" entityId={slug} />
        <ThemeDossier theme={theme} backHref={backHref} nodes={nodes} companies={companies} events={events} tickerPages={tickerPages} noScores={noScores} investors={investors} investorsFailed={read.failed} scanFailed={data.unavailable === true} filingsConnected={Boolean(env.NEXT_PUBLIC_SUPABASE_URL && env.NEXT_PUBLIC_SUPABASE_ANON_KEY)} />

        {/* As the theme list: the research and the month it was written. Its scale and date sit by How it scores. */}
        <SourceLine words={`Lyra research, written ${RESEARCH_AS_OF}${scan ? `, with prices from ${scan}` : ''}`} />
      </div>
    </AppShell>
  );
}
