import { AppShell } from '@/components/AppShell';
import { Notice, SourceLine } from '@/components/ScreenKit';
import { PageHeader } from '@/components/ScreenKitForms';
import { LoopGoalCard, LoopIdeaCard, LoopPaidCard, LoopSteps, LoopTryingCard } from '@/components/loop/LoopCards';
import { LoopTry } from '@/components/loop/LoopTry';
import { CannotTry } from '@/components/practice/CannotTry';
import { getUserConstraints } from '@/lib/ai/user-context';
import { getDashboardData } from '@/lib/data';
import { goalNow, moneyUnread } from '@/lib/goal-now';
import { readSavedGoal } from '@/lib/goal-saved';
import { localDayIso } from '@/lib/local-day';
import { holdingsPriced, loopGoal } from '@/lib/loop/goal';
import type { TodaysIdea } from '@/lib/loop/idea';
import { readTodaysIdea } from '@/lib/loop/read-idea';
import { aheadBehind, checkedTo, latestResult, tryingNow } from '@/lib/loop/trades';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { whyNotTry } from '@/lib/trading/can-try';
import { readPretendTrades, type PretendTradesRead } from '@/lib/trading/pretend-trades';
import { readTradeSplits } from '@/lib/trading/trade-splits-read';

export const metadata = { title: 'Test an idea' };
export const dynamic = 'force-dynamic';

/**
 * The whole loop on one page, for someone signed in (goal-test-loop-b-v3.html): their real goal, today's idea with
 * its evidence and its risk, trying it with pretend money, and whether the last one paid. It joins parts that already
 * exist. Each part is read on its own, so one that fails never hides the other three. No order is placed here.
 */
export default async function TestAnIdeaPage() {
  const [data, saved, constraints, client] = await Promise.all([getDashboardData(), readSavedGoal(), getUserConstraints().catch(() => null), createSupabaseServerClient().catch(() => null)]);
  const user = client ? ((await client.auth.getUser().catch(() => null))?.data.user ?? null) : null;
  // Their own goal and pretend trades: not for a visitor on Look around, nor a site with no accounts.
  const mine = client !== null && user !== null && data.mode === 'supabase' && data.lookAround !== true;
  const now = new Date();

  const [idea, trades]: [TodaysIdea, PretendTradesRead] = mine && client && user
    ? await Promise.all([
        readTodaysIdea(client, user.id, now.getTime()).catch((): TodaysIdea => ({ state: 'failed' })),
        readPretendTrades(client, user.id, now, readTradeSplits).catch((): PretendTradesRead => ({ state: 'failed' })),
      ])
    : [{ state: 'none' }, { state: 'none' }];

  const goal = loopGoal({
    saved: data.unavailable && saved.state === 'saved' ? { state: 'unread' } : saved,
    live: mine,
    unread: moneyUnread(saved, constraints?.baseCurrency ?? null),
    now: goalNow(data.portfolio, constraints, data.fx ?? null),
    today: localDayIso(now),
    priced: holdingsPriced(data.portfolio),
    cash: (constraints?.cashAvailable ?? 0) > 0,
  });
  const kept = trades.state === 'ready' ? trades.trades : [];
  const trying = tryingNow(kept, now);
  const result = latestResult(kept);
  const tradesState = trades.state === 'failed' ? 'failed' : trades.state === 'ready' ? 'ready' : 'none';
  // Only while it is in Trying now: once its checks are done the idea's evidence is shown again.
  const tryingIdea = idea.state === 'idea' && trying.some((row) => row.symbol === idea.idea.symbol);

  // An idea can rest on insider buying alone, so its company may have no score. The button is offered only where the order can be placed.
  const tryIt = (symbol: string) => {
    const why = data.unavailable ? null : whyNotTry(data.signals.find((row) => row.symbol === symbol), symbol, now);
    return why ? <CannotTry why={why} /> : <LoopTry symbol={symbol} />;
  };

  return (
    <AppShell data={data}>
      <div className="mx-auto max-w-3xl space-y-[16px] pb-28 text-ink lg:max-w-[1160px] xl:pb-6">
        <PageHeader title="Test an idea" backHref="/" />
        {!mine ? (
          <section className="terminal-panel rounded-panel p-[16px]">
            <Notice headline="Sign in to test an idea with pretend money." lines={['This page shows your own goal and your own pretend trades.']} link={{ label: 'Sign in', href: '/auth/login' }} />
          </section>
        ) : (
          <>
            <LoopSteps on={[goal.state === 'standing' || goal.state === 'no_standing', idea.state === 'idea', trying.length > 0, result !== null]} />
            <LoopGoalCard goal={goal} />
            <LoopIdeaCard read={idea} trying={tryingIdea} action={tryIt} />
            <LoopTryingCard state={tradesState} rows={trying} />
            <LoopPaidCard state={tradesState} result={result} counts={trades.state === 'ready' ? aheadBehind(trades.counts) : null} countsTo={checkedTo(kept)} />
            {/* Each card names its own figures' sources and days: one line here could not, and read as the source of them all. */}
            <SourceLine words="Past results do not predict the next one" />
          </>
        )}
      </div>
    </AppShell>
  );
}
