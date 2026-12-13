import { scoreBandsText } from '@/lib/score-bands';
import { cookies } from 'next/headers';
import { parseViewMode, VIEW_MODE_COOKIE } from '@/lib/view-mode';
import { BellPlus } from 'lucide-react';
import { WatchlistCounts } from '@/components/watchlist/WatchlistCounts';
import { AppShell } from '@/components/AppShell';
import { AddWatchRuleForm } from '@/components/watchlist/AddWatchRuleForm';
import {
  LocalWatchRules,
  SoloWatchlistMetrics,
} from '@/components/watchlist/LocalWatchRules';
import { TriggerExplanations, WatchTriggers } from '@/components/watchlist/WatchTriggers';
import { getDashboardData } from '@/lib/data';
import { scoreCadence } from '@/lib/format';
import { WatchlistEmpty, WatchlistIntro } from '@/components/watchlist/WatchlistIntro';

export const metadata = { title: 'Watchlist triggers' };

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
      <div className="space-y-3 pb-28 xl:pb-6">
        {soloMode ? (
          <SoloWatchlistMetrics signals={data.signals} simple={simple} />
        ) : (
          <WatchlistCounts rows={watchlist} simple={simple} />
        )}

        {soloMode && <LocalWatchRules showEmpty signals={data.signals} />}

        <section className="grid gap-3 xl:grid-cols-[1fr_360px]">
          <div className="terminal-panel overflow-hidden rounded-panel">
            <WatchlistIntro bands={scoreBandsText(!soloMode)} cadence={scoreCadence(soloMode)} />
            {!soloMode && watchlist.length === 0 ? (
              <WatchlistEmpty />
            ) : (
              <WatchTriggers rows={watchlist} signals={data.signals} soloMode={soloMode} simple={simple} scanNoteShownAbove={soloMode} />
            )}
          </div>

          {/* On a phone, adding a name comes before an empty list of them. */}
          <aside className="space-y-3 max-xl:order-first">
            <section id="watch-rule" className="terminal-panel scroll-mt-20 rounded-panel p-3">
              <div className="flex items-center gap-2">
                <BellPlus className="text-accent" size={16} />
                <h2 className="text-sm font-semibold uppercase tracking-[0.14em] text-ink-title">Watch rule</h2>
              </div>
              <div className="mt-3">
                <AddWatchRuleForm />
              </div>
            </section>

            {/* Solo/demo only (renders null when Supabase is configured): the browser-local
                rules the form above saves - without this the demo-mode save was invisible. */}
            {!soloMode && <LocalWatchRules />}

            <TriggerExplanations rows={watchlist} signals={data.signals} soloMode={soloMode} />
          </aside>
        </section>
      </div>
    </AppShell>
  );
}
