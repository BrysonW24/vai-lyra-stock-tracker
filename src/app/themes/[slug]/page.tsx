import { notFound } from 'next/navigation';
import { SourceLine } from '@/components/ScreenKit';
import { AppShell } from '@/components/AppShell';
import { ThemeDossier } from '@/components/themes/ThemeDossier';
import { TwinCaptureBeacon } from '@/components/twin/TwinCaptureBeacon';
import { getDashboardData } from '@/lib/data';
import { knownScores } from '@/lib/score-words';
import {
  getCapitalEvents,
  getInvestorsForTheme,
  getNodesForTheme,
  getTheme,
  getThemes,
  scoreThemeCompanies,
} from '@/lib/world-radar';

export function generateStaticParams(): { slug: string }[] {
  return getThemes().map((theme) => ({ slug: theme.slug }));
}

/** The tab is named for the theme: "Power Grid · Lyra". */
export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return { title: getTheme(slug)?.name ?? 'Theme' };
}

export default async function ThemeDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const theme = getTheme(slug);
  if (!theme) {
    notFound();
  }

  const data = await getDashboardData();
  const momentumBySymbol = knownScores(data.signals.filter((s) => !s.sample));

  const nodes = getNodesForTheme(slug);
  const companies = scoreThemeCompanies(slug, momentumBySymbol);
  const events = getCapitalEvents(slug);
  const themeSymbols = new Set(companies.map((c) => c.symbol));
  const investors = getInvestorsForTheme(slug).filter((investor) =>
    investor.moves.some((move) => themeSymbols.has(move.symbol)),
  );

  return (
    <AppShell data={data}>
      <div className="space-y-3 pb-28 xl:pb-6">
        <TwinCaptureBeacon eventType="theme_open" entityType="theme" entityId={slug} />
        <ThemeDossier theme={theme} nodes={nodes} companies={companies} events={events} investors={investors} />

        <SourceLine source="Lyra research" />
      </div>
    </AppShell>
  );
}
