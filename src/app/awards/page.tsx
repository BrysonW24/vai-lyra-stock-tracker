import { AppShell } from '@/components/AppShell';
import { getThemes } from '@/lib/world-radar';
import { GovAwardsView } from '@/components/gov/GovAwardsView';
import { getDashboardData } from '@/lib/data';
import { resolveGovAwards } from '@/lib/ingestion/usaspending';

/** The page carries the name the menu opens it by (nav-pages.ts). explore-awards.html heads it Gov Awards, the name it had before. */
const TITLE = 'Government contracts';

export const metadata = { title: TITLE };

// Live USAspending pull is time-bounded, retried, 6h-cached and reports empty or failed reads,
// so it never throws to the page. Kept dynamic so a fresh cron-warmed cache is picked up.
export const dynamic = 'force-dynamic';

export default async function AwardsPage() {
  const [data, awards] = await Promise.all([getDashboardData(), resolveGovAwards()]);

  return (
    <AppShell data={data}>
      <div className="mx-auto max-w-3xl space-y-[12px] pb-28 xl:pb-6">
        {/* The view draws the header: an opened award takes its place, and a failed read changes its second line. */}
        <GovAwardsView
          title={TITLE}
          companies={Object.fromEntries(data.signals.map((s) => [s.symbol, s.companyName]))}
          industries={Object.fromEntries(data.tickers.filter((t) => t.industry).map((t) => [t.symbol, t.industry]))}
          themes={Object.fromEntries(getThemes().map((theme) => [theme.slug, theme.name]))}
          awards={awards.awards}
          source={awards.source}
          fetchedAt={awards.fetchedAt}
          liveAwardCount={awards.liveAwardCount}
          readStatus={awards.readStatus}
          recipientsSucceeded={awards.recipientsSucceeded}
          recipientsQueried={awards.recipientsQueried}
        />
      </div>
    </AppShell>
  );
}
