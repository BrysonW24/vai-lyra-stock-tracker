import { cookies } from 'next/headers';
import { parseViewMode, VIEW_MODE_COOKIE } from '@/lib/view-mode';
import { WatchlistCounts } from '@/components/watchlist/WatchlistCounts';
import { AppShell } from '@/components/AppShell';
import { AddWatchRuleForm } from '@/components/watchlist/AddWatchRuleForm';
import { SoloWatchlistMetrics } from '@/components/watchlist/LocalWatchRules';
import { WatchTriggers } from '@/components/watchlist/WatchTriggers';
import { getDashboardData } from '@/lib/data';
import { groupsBySymbol } from '@/lib/group-names';
import { WatchlistAlerts } from '@/components/watchlist/BookAlerts';
import { WatchlistHeading } from '@/components/watchlist/WatchlistIntro';
import { scoredNames } from '@/lib/solo-not-scored';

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
          line on where it all comes from (WatchTriggers draws the list's card and that line). */}
      <div className="mx-auto max-w-3xl space-y-[12px] pb-28 xl:max-w-none xl:pb-6">
        <WatchlistHeading />
        {soloMode ? (
          <SoloWatchlistMetrics signals={data.signals} simple={simple} />
        ) : (
          <WatchlistCounts rows={watchlist} simple={simple} />
        )}

        <WatchlistAlerts names={watchlist}>
          <section id="watch-rule" className="scroll-mt-20 rounded-panel border border-line bg-panel px-[12px] pb-[2px] pt-[12px]">
            <AddWatchRuleForm scored={soloMode ? scoredNames(data.signals) : undefined} />
          </section>

          <WatchTriggers rows={watchlist} signals={data.signals} soloMode={soloMode} simple={simple} groups={groupsBySymbol(data.tickers ?? [])} />
        </WatchlistAlerts>
      </div>
    </AppShell>
  );
}
