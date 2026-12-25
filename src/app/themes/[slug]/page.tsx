import { notFound } from 'next/navigation';
import { AppShell } from '@/components/AppShell';
import { ThemeOverview } from '@/components/themes/page/ThemePages';
import { TwinCaptureBeacon } from '@/components/twin/TwinCaptureBeacon';
import { getDashboardData } from '@/lib/data';
import { getThemeFacts } from '@/lib/theme-facts';
import { getTheme, getThemes } from '@/lib/world-radar';
import { DossierPage } from './dossier';
import { appList } from './theme-page';

export function generateStaticParams(): { slug: string }[] {
  return getThemes().map((theme) => ({ slug: theme.slug }));
}

/** The tab is named for the theme: "Power Grid · Lyra". */
export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return { title: getTheme(slug)?.name ?? 'Theme' };
}

/** A theme listed in `theme-facts/index.ts` opens on its ten parts; any other opens on Lyra's research, as before. */
export default async function ThemeDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const theme = getTheme(slug);
  if (!theme) {
    notFound();
  }
  const facts = getThemeFacts(slug);
  if (!facts) return DossierPage({ theme });

  return (
    <AppShell data={await getDashboardData()}>
      <div className="pb-28 xl:pb-6">
        <TwinCaptureBeacon eventType="theme_open" entityType="theme" entityId={slug} />
        <ThemeOverview facts={facts} name={theme.name} companies={appList(slug)} opens={new Set()} />
      </div>
    </AppShell>
  );
}
