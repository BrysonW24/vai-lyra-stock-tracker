import { scoreBandsText } from '@/lib/score-bands';
import { cookies } from 'next/headers';
import { parseViewMode, VIEW_MODE_COOKIE } from '@/lib/view-mode';
import { WatchlistCounts } from '@/components/watchlist/WatchlistCounts';
import { AppShell } from '@/components/AppShell';
import { AddWatchRuleForm } from '@/components/watchlist/AddWatchRuleForm';
import { SoloWatchlistMetrics } from '@/components/watchlist/LocalWatchRules';
import { WatchTriggers } from '@/components/watchlist/WatchTriggers';
import { getDashboardData } from '@/lib/data';
import { scoreCadence } from '@/lib/format';
import { WatchlistHeading, WatchlistSource } from '@/components/watchlist/WatchlistIntro';

export const metadata = { title: 'Watchlist' };

export default async function WatchlistPage() {
  const simple = parseViewMode((await cookies()).get(VIEW_MODE_COOKIE)?.value) === 'simple';
  const data = await getDashboardData();
  const soloMode = !(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );
  // Static demo watchlist rows are a market showcase, not this Solo user's watchlist: Solo rows
  // are built in the browser by WatchTriggers.
  const watchlist = soloMode ? [] : data.watchlist;
  return (
    <AppShell data={data}>
      {/* One order on every width: the count, one line to add a name, the list, then one muted
          line on where it all comes from. */}
      <div className="mx-auto max-w-3xl space-y-3 pb-28 xl:max-w-none xl:pb-6">
        <WatchlistHeading />
        {soloMode ? (
          <SoloWatchlistMetrics signals={data.signals} simple={simple} />
        ) : (
          <WatchlistCounts rows={watchlist} simple={simple} />
        )}

        <section id="watch-rule" className="scroll-mt-20 rounded-panel border border-line bg-panel p-3">
          <AddWatchRuleForm />
        </section>

        <section className="overflow-hidden rounded-panel border border-line bg-panel">
          <WatchTriggers rows={watchlist} signals={data.signals} soloMode={soloMode} simple={simple} />
        </section>

        <WatchlistSource bands={scoreBandsText(!soloMode)} cadence={scoreCadence(soloMode)} soloMode={soloMode} />
      </div>
    </AppShell>
  );
}
