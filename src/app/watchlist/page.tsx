import { scoreBandsText } from '@/lib/score-bands';
import { BellPlus } from 'lucide-react';
import { APPROACHING_RULE } from '@/lib/watchlist-rule';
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

export const metadata = { title: 'Watchlist' };

export default async function WatchlistPage() {
  const data = await getDashboardData();
  const soloMode = !(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );
  // Static demo watchlist rows are a market showcase, not this Solo user's watchlist: Solo rows
  // are built in the browser by WatchTriggers.
  const watchlist = soloMode ? [] : data.watchlist;
  const approaching = watchlist.filter((item) => item.triggerState === 'approaching').length;
  const triggered = watchlist.filter((item) => item.triggerState === 'triggered').length;
  // Only this reader's own names: the last run's global counts (names tracked, alerts sent across
  // every account) are not theirs and are left off.
  const scoredCount = watchlist.filter((item) => item.scanned !== false).length;
  const bestScore = Math.max(...watchlist.map((item) => item.signalScore), 0);

  return (
    <AppShell data={data}>
      <div className="space-y-3 pb-28 xl:pb-6">
        {soloMode ? (
          <SoloWatchlistMetrics signals={data.signals} />
        ) : (
        <section className="grid grid-cols-3 gap-1.5 md:grid-cols-4 xl:grid-cols-6">
          {[
            ['Watching', watchlist.length.toString(), 'text-ink'],
            ['Approaching', approaching.toString(), 'text-accent'],
            ['Triggered', triggered.toString(), triggered > 0 ? 'text-positive' : 'text-ink-3'],
            ['Best setup', bestScore.toString(), 'text-ink'],
            ['Scored', scoredCount.toString(), 'text-blue-focus'],
          ].map(([label, value, tone]) => (
            <div className="terminal-panel rounded-cell p-2" key={label} title={label === 'Approaching' ? APPROACHING_RULE : undefined}>
              <p className="truncate text-[9px] uppercase tracking-[0.12em] text-ink-3">{label}</p>
              <p className={`numeric mt-0.5 truncate font-mono text-sm font-semibold md:text-base ${tone}`}>{value}</p>
            </div>
          ))}
        </section>
        )}

        {soloMode && <LocalWatchRules showEmpty />}

        <section className="grid gap-3 xl:grid-cols-[1fr_360px]">
          <div className="terminal-panel overflow-hidden rounded-panel">
            <WatchlistIntro bands={scoreBandsText(!soloMode)} cadence={scoreCadence(soloMode)} />
            {!soloMode && watchlist.length === 0 ? (
              <WatchlistEmpty />
            ) : (
              <WatchTriggers rows={watchlist} signals={data.signals} soloMode={soloMode} />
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
