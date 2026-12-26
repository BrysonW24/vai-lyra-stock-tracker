import { cookies } from 'next/headers';
import { parseViewMode, VIEW_MODE_COOKIE } from '@/lib/view-mode';
import { WatchlistCounts } from '@/components/watchlist/WatchlistCounts';
import { AppShell } from '@/components/AppShell';
import { AddWatchRuleForm } from '@/components/watchlist/AddWatchRuleForm';
import { SoloWatchlistMetrics } from '@/components/watchlist/LocalWatchRules';
import { WatchTriggers } from '@/components/watchlist/WatchTriggers';
import { TourWatchlist } from '@/components/watchlist/TourWatchlist';
import { getDashboardData, getSampleWatchlist } from '@/lib/data';
import { TOUR_NAMES_COOKIE, tourShown } from '@/lib/looking-around';
import { groupsBySymbol } from '@/lib/group-names';
import { WatchlistAlerts } from '@/components/watchlist/BookAlerts';
import { WatchlistHeading } from '@/components/watchlist/WatchlistIntro';
import { scoredNames } from '@/lib/solo-not-scored';
import { notCountedWords, rowNewsMarks } from '@/lib/news/against-usual';
import { readCompanyDays } from '@/lib/news/read-against-usual';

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
  // Only a visitor on Look around has one: their list opens on the sample.
  const sample = data.lookAround ? await getSampleWatchlist() : null;
  if (sample) {
    return (
      <AppShell data={data}>
        <div className="mx-auto max-w-3xl space-y-[12px] pb-28 xl:max-w-none xl:pb-6">
          <TourWatchlist sample={sample} signals={data.signals} groups={groupsBySymbol(data.tickers ?? [])} simple={simple} start={tourShown((await cookies()).get(TOUR_NAMES_COOKIE)?.value)} />
        </div>
      </AppShell>
    );
  }
  // News against usual, for an account's own list. Where nothing is counted yet, or the read failed, the rows carry
  // no mark and the line says nothing: a list never shows a guess.
  const days = soloMode || watchlist.length === 0 ? 'none' : await readCompanyDays();
  const counted = days === 'none' || days === 'unread' || days.rows.length === 0 ? null : rowNewsMarks(watchlist.map((row) => row.symbol), days.rows, days.today);
  const news = counted ? { marks: counted.marks, notCounted: notCountedWords(counted.notCounted) } : undefined;
  return (
    <AppShell data={data}>
      {/* One order on every width (v3 review, money screens, 4: names before forms): the name with Add beside it,
          the counts in one line, the list with its one muted line on where it all comes from (WatchTriggers draws
          both), then the alerts line and the add form. */}
      <div className="mx-auto max-w-3xl space-y-[12px] pb-28 xl:max-w-none xl:pb-6">
        <WatchlistHeading />
        {soloMode ? (
          <SoloWatchlistMetrics signals={data.signals} simple={simple} />
        ) : (
          <WatchlistCounts rows={watchlist} simple={simple} />
        )}

        <WatchlistAlerts
          names={watchlist}
          foot={
            <section id="watch-rule" data-holds-place className="scroll-mt-20 rounded-panel border border-line bg-panel px-[12px] pb-[2px] pt-[12px]">
              <AddWatchRuleForm scored={soloMode ? scoredNames(data.signals) : undefined} watched={watchlist} />
            </section>
          }
        >
          <WatchTriggers rows={watchlist} signals={data.signals} soloMode={soloMode} simple={simple} groups={groupsBySymbol(data.tickers ?? [])} news={news} />
        </WatchlistAlerts>
      </div>
    </AppShell>
  );
}
