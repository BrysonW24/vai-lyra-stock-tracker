import { Suspense } from 'react';
import Link from 'next/link';
import { AppShell } from '@/components/AppShell';
import { ChartOutline } from '@/components/ScreenKitCharts';
import { DataUnavailable } from '@/components/DataUnavailable';
import { NOTICE_LINK } from '@/components/ScreenKit';
import { PageHeader } from '@/components/ScreenKitForms';
import { TryAgain } from '@/components/TryAgain';
import { NoAccountGoal, NoGoalYet } from '@/components/goal/NoGoal';
import { NothingToDraw, RoadFailed } from '@/components/goal/RoadViews';
import { RoadPage } from '@/components/goal/RoadPage';
import { getUserConstraints } from '@/lib/ai/user-context';
import { getDashboardData } from '@/lib/data';
import { getFxRatesLive } from '@/lib/market-context-live';
import { formatWholeCurrency } from '@/lib/format';
import { formatRate } from '@/lib/goal';
import { monthWords } from '@/lib/goal-chart';
import type { SavedGoal } from '@/lib/goal-input';
import { goalNow, roadStart, type RoadStart } from '@/lib/goal-now';
import { readGoalRoad } from '@/lib/goal-road-read';
import { readSavedGoal } from '@/lib/goal-saved';

export const metadata = { title: 'Your goal' };
export const dynamic = 'force-dynamic';

const CARD = 'terminal-panel rounded-panel';

function goalWords(goal: SavedGoal, start: RoadStart): string {
  const money = (value: number) => formatWholeCurrency(value, goal.currency);
  const by = goal.targetDate ? monthWords(goal.targetDate) : null;
  const target = goal.kind === 'amount' ? `${money(goal.targetValue)}${by ? ` by ${by}` : ''}` : `${formatRate(goal.targetValue)} a year${by ? ` to ${by}` : ''}`;
  return 'lines' in start ? target : `${target} · ${money(start.amount)} ${start.given ? 'when you set it' : 'now'}`;
}

async function Road({ goal, amount, names, firstYears }: { goal: SavedGoal; amount: number; names: number; firstYears: boolean }) {
  const road = await readGoalRoad(goal, amount, { firstYears }).catch(() => null);
  return road ? <RoadPage road={road} names={names} /> : <section className={CARD}><RoadFailed retry={<TryAgain />} /></section>;
}

/** Your own goal and the road to it. Personal only: signed out and in Solo there is no goal to show. */
export default async function GoalPage({ searchParams }: { searchParams?: Promise<Record<string, string | string[] | undefined>> }) {
  const [params, data, saved, constraints, fx] = await Promise.all([searchParams, getDashboardData(), readSavedGoal(), getUserConstraints().catch(() => null), getFxRatesLive().catch(() => null)]);
  const now = goalNow(data.portfolio, constraints, fx);
  const goal = saved.state === 'saved' && data.mode === 'supabase' ? saved.goal : null;
  const start = goal && roadStart(goal, now);
  return (
    <AppShell data={data}>
      <div className="mx-auto max-w-3xl space-y-[16px] pb-28 text-ink lg:max-w-[1160px] xl:pb-6">
        <PageHeader title="Your goal" sub={goal && start && !data.unavailable ? goalWords(goal, start) : undefined} backHref="/" />
        {saved.state === 'signed_out' || data.mode !== 'supabase' ? (
          <NoAccountGoal solo={data.mode === 'solo'} />
        ) : saved.state === 'none' ? (
          <section className={CARD}><NoGoalYet /></section>
        ) : !goal || !start || data.unavailable ? (
          <DataUnavailable what={goal ? 'your holdings' : 'your goal'} />
        ) : (
          <>
            {'lines' in start ? (
              <section className={CARD}><NothingToDraw lines={start.lines} button="Change your goal" /></section>
            ) : (
              <Suspense fallback={<div role="status" className={`${CARD} p-[16px]`}><span className="sr-only">Loading the road to your goal</span><ChartOutline tall={176} /></div>}>
                <Road goal={goal} amount={start.amount} names={data.portfolio.length} firstYears={params?.first === '10'} />
              </Suspense>
            )}
            {now.note ? <p className="px-[4px] text-small text-ink-3">{now.note}</p> : null}
            <p className="px-[4px] text-sub"><Link href="/goal/set" className={NOTICE_LINK}>Change your goal</Link></p>
          </>
        )}
      </div>
    </AppShell>
  );
}
