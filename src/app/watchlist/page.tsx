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
import { pageTitleClass } from '@/lib/ui';
import { scoreCadence } from '@/lib/format';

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
            ['Tracked', data.latestRun.watchlistOverlaysCreated.toString(), 'text-blue-focus'],
            // Engine truth from the latest run - this tile used to hardcode 'Off', which was
            // simply false for anyone with alerts configured.
            ['Alerts sent', data.latestRun.alertsSent.toString(), data.latestRun.alertsSent > 0 ? 'text-positive' : 'text-ink-3'],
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
            <div className="border-b border-line px-3 py-3">
              <h1 className={pageTitleClass}>Watchlist triggers</h1>
              {/* Desktop: help copy always visible. Mobile: collapsed behind a native
                  <details> so six lines of explanation stop pushing the list below the fold. */}
              <p className="mt-1 hidden text-[11px] leading-relaxed text-ink-3 md:block">
                <span className="font-semibold text-ink-2">Setup score (0-100)</span> = how strongly each name reads as a beaten-down stock showing an early turn, from five signals: RSI in the reset band + an improving (still-negative) MACD histogram + price near its 60-day low + trend + volume. <span className="text-positive">60+</span> = watchlist-worthy, <span className="text-accent">75+</span> = alert. Higher means a clearer early-turn setup - not buying strength, and not a price target or fundamentals rating. {scoreCadence(soloMode)}
              </p>
              <details className="mt-1 md:hidden">
                <summary className="cursor-pointer list-none py-1 font-mono text-[11px] text-blue-info">What does the setup score mean?</summary>
                <p className="pb-1 text-[11px] leading-relaxed text-ink-3">
                  <span className="font-semibold text-ink-2">Setup score (0-100)</span> = how strongly each name reads as a beaten-down stock showing an early turn, from five signals: RSI in the reset band + an improving (still-negative) MACD histogram + price near its 60-day low + trend + volume. <span className="text-positive">60+</span> = watchlist-worthy, <span className="text-accent">75+</span> = alert. {scoreCadence(soloMode)}
                </p>
              </details>
            </div>
            <WatchTriggers rows={watchlist} signals={data.signals} soloMode={soloMode} />
          </div>

          {/* On a phone, adding a name comes before an empty list of them. */}
          <aside className="space-y-3 max-xl:order-first">
            <section className="terminal-panel rounded-panel p-3">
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
