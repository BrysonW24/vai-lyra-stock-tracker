import { notFound } from 'next/navigation';
import { SourceLine } from '@/components/ScreenKit';
import { AppShell } from '@/components/AppShell';
import { ThemeDossier } from '@/components/themes/ThemeDossier';
import { TwinCaptureBeacon } from '@/components/twin/TwinCaptureBeacon';
import { getDashboardData } from '@/lib/data';
import { env } from '@/lib/env';
import { getInvestorsRead } from '@/lib/investor-filings';
import { isRetired } from '@/lib/retired-symbols';
import { tickerPageState, type TickerPageState } from '@/lib/scan-coverage';
import { scanBehind } from '@/lib/small-caps-view';
import { knownScores } from '@/lib/score-words';
import { RESEARCH_AS_OF } from '@/lib/research-as-of';
import {
  getCapitalEvents,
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
  const scan = scanBehind(companies, data.signals);
  const events = getCapitalEvents(slug);
  // The stock page's own test for a name it can open, with the names retired by hand, as an opened listing asks it.
  const tickerPages: Record<string, TickerPageState> = Object.fromEntries(
    await Promise.all(companies.map(async ({ symbol }) => {
      const state = tickerPageState(symbol, data);
      return [symbol, state === 'scanned' && (await isRetired(symbol)) ? 'not-scanned' : state] as const;
    })),
  );
  const themeSymbols = new Set(companies.map((c) => c.symbol));
  // The stored filings, not the hand-typed list. A failed read says so; it never falls back to typed moves.
  const read = await getInvestorsRead();
  const investors = read.investors.filter((investor) => investor.moves.some((move) => themeSymbols.has(move.symbol)));

  return (
    <AppShell data={data}>
      <div className="space-y-3 pb-28 xl:pb-6">
        <TwinCaptureBeacon eventType="theme_open" entityType="theme" entityId={slug} />
        <ThemeDossier theme={theme} nodes={nodes} companies={companies} events={events} tickerPages={tickerPages} investors={investors} investorsFailed={read.failed} scanFailed={data.unavailable === true} filingsConnected={Boolean(env.NEXT_PUBLIC_SUPABASE_URL && env.NEXT_PUBLIC_SUPABASE_ANON_KEY)} />

        {/* As the theme list: the research and the month it was written. Its scale and date sit by How it scores. */}
        <SourceLine words={`Lyra research, written ${RESEARCH_AS_OF}${scan ? `, with prices from ${scan}` : ''}`} />
      </div>
    </AppShell>
  );
}
