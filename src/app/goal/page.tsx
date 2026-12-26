import { Suspense, type ReactNode } from 'react';
import Link from 'next/link';
import { AppShell } from '@/components/AppShell';
import { ChartOutline } from '@/components/ScreenKitCharts';
import { DataUnavailable } from '@/components/DataUnavailable';
import { ListCard, NOTICE_LINK, PlainRow } from '@/components/ScreenKit';
import { PageHeader } from '@/components/ScreenKitForms';
import { TryAgain } from '@/components/TryAgain';
import { limitHref, pictureHref } from '@/components/goal/GoalPictureCard';
import { NoAccountGoal, NoGoalYet } from '@/components/goal/NoGoal';
import { NothingToDraw, RoadFailed } from '@/components/goal/RoadViews';
import { RoadPage } from '@/components/goal/RoadPage';
import { MadeUpSwitch } from '@/components/goal/MadeUpControls';
import { MadeUpPage } from '@/components/goal/MadeUpPage';
import { MonthlyQuestion } from '@/components/goal/MonthlyQuestion';
import { MonthsNotLoaded, YourMonths } from '@/components/goal/YourMonths';
import { getUserConstraints } from '@/lib/ai/user-context';
import { getDashboardData } from '@/lib/data';
import { formatWholeMoney } from '@/lib/format';
import { formatRate } from '@/lib/goal';
import { monthWords } from '@/lib/goal-chart';
import { PICTURES_ROW_LINE } from '@/lib/goal-picture-cards';
import type { SavedGoal } from '@/lib/goal-input';
import { pathNow, whyTitle } from '@/lib/goal-why';
import { goalNow, leftOutNote, moneyUnread, roadStart, type RoadStart } from '@/lib/goal-now';
import { monthlyNow, monthsKeptOnly, monthsWithoutGoal } from '@/lib/goal-monthly';
import { readGoalMonths } from '@/lib/goal-months-read';
import { readFee } from '@/lib/goal-fee';
import { withinRange } from '@/lib/goal-made-up';
import { hasGoalMessages } from '@/lib/goal-messages/open';
import { readGoalRoad, readMadeUp } from '@/lib/goal-road-read';
import { localDayIso } from '@/lib/local-day';
import { readSavedGoal } from '@/lib/goal-saved';
import { uniqueNames } from '@/lib/portfolio-totals';

export const metadata = { title: 'Your goal' };
export const dynamic = 'force-dynamic';

const CARD = 'terminal-panel rounded-panel';

function goalWords(goal: SavedGoal, start: RoadStart): string {
  const money = (value: number) => formatWholeMoney(value, goal.currency);
  const by = goal.targetDate ? monthWords(goal.targetDate) : null;
  const target = goal.kind === 'amount' ? `${money(goal.targetValue)}${by ? ` by ${by}` : ''}` : `${formatRate(goal.targetValue)} a year${by ? ` to ${by}` : ''}`;
  return 'lines' in start ? target : `${target} · ${money(start.amount)} ${start.given ? 'when you set it' : 'now'}`;
}

async function Road({ goal, amount, names, firstYears, beside }: { goal: SavedGoal; amount: number; names: number; firstYears: boolean; beside: ReactNode }) {
  const road = await readGoalRoad(goal, amount, { firstYears }).catch(() => null);
  return road ? <RoadPage road={road} names={names} beside={beside} /> : <><section className={CARD}><RoadFailed retry={<TryAgain />} /></section>{beside}</>;
}

async function MadeUp({ goal, amount, names, feePct, beside }: { goal: SavedGoal; amount: number; names: number; feePct: number; beside: ReactNode }) {
  const range = await readMadeUp(goal, amount, feePct).catch(() => null);
  if (range && range !== 'too_many' && range.status !== 'unreadable') return <MadeUpPage range={range} names={names} beside={beside} />;
  const headline = range === 'too_many' ? 'That is a lot of looks in a short time.' : range ? 'This goal could not be read.' : undefined;
  return (
    <>
      <section className={CARD}>
        <div className="px-[16px] pt-[16px]"><MadeUpSwitch view="made-up" /></div>
        <RoadFailed headline={headline} then={range === 'too_many' ? 'Try again in a few minutes.' : undefined} retry={<TryAgain />} />
      </section>
      {beside}
    </>
  );
}

/** Your own goal and the road to it. Personal only: signed out and in Solo there is no goal to show. */
export default async function GoalPage({ searchParams }: { searchParams?: Promise<Record<string, string | string[] | undefined>> }) {
  const [params, data, saved, constraints, kept, messages] = await Promise.all([searchParams, getDashboardData(), readSavedGoal(), getUserConstraints().catch(() => null), readGoalMonths(), hasGoalMessages()]);
  // The rate Home and Portfolio total with, so the goal starts from the same figure.
  const now = goalNow(data.portfolio, constraints, data.fx ?? null);
  const goal = saved.state === 'saved' && data.mode === 'supabase' ? saved.goal : null;
  const unread = moneyUnread(saved, constraints?.baseCurrency ?? null);
  const start = goal && !unread ? roadStart(goal, now) : null;
  // Their monthly amount and what they said, month by month. Left out when the months were not read, or they add nothing each month.
  const monthly = goal && kept ? monthlyNow(goal, kept.months, localDayIso(new Date()), { differs: kept.differs, keeps: kept.keeps, amountNow: start && 'amount' in start && !start.given && (now.whole ?? !now.note) ? start.amount : null }) : null;
  // A reader who adds nothing each month now still sees the months kept from when they did, and can clear them. They are never asked.
  const before = goal && !monthly && kept && kept.months.length > 0 ? <YourMonths monthly={monthsKeptOnly(goal, localDayIso(new Date()))} months={kept.months} /> : null;
  // After Clear goal the months and reasons are still kept. They are listed under the card, with Clear: nothing is deleted unasked, and nothing kept is hidden.
  const left = saved.state === 'none' && kept ? monthsWithoutGoal(kept.months, localDayIso(new Date())) : null;
  // Where they stand on their path, for the way to the page that explains it.
  const path = goal && start && 'amount' in start && !start.given ? pathNow(goal, localDayIso(new Date()), start.amount) : null;
  const madeUp = params?.view === 'made-up';
  const feePct = typeof params?.fee === 'string' ? (readFee(params.fee) ?? 0) : 0;
  const months = monthly && kept ? <YourMonths monthly={monthly} months={kept.months} /> : before ? before : goal && goal.monthlyAddition > 0 && !kept ? <MonthsNotLoaded /> : null;
  return (
    <AppShell data={data}>
      <div className="mx-auto max-w-3xl space-y-[16px] pb-28 text-ink lg:max-w-[1160px] xl:pb-6">
        <PageHeader title="Your goal" sub={goal && start && !data.unavailable ? goalWords(goal, start) : undefined} backHref="/" />
        {saved.state === 'signed_out' || data.mode !== 'supabase' ? (
          <NoAccountGoal solo={data.mode === 'solo'} />
        ) : saved.state === 'none' ? (
          <><section className={CARD}><NoGoalYet /></section>{left && kept ? <YourMonths monthly={left} months={kept.months} noGoal /> : null}</>
        ) : !goal || !start || data.unavailable ? (
          <DataUnavailable what={!goal ? 'your goal' : unread ? 'your cash and currency' : 'your holdings'} />
        ) : (
          <>
            {/* The monthly question, the same piece as in Home's goal card: asked once across the two. */}
            {monthly ? <MonthlyQuestion monthly={monthly} card /> : null}
            {'lines' in start ? (
              <><section className={CARD}><NothingToDraw lines={start.lines} {...(start.fix === 'holdings' ? { button: 'Open your holdings', href: '/holdings' } : { button: 'Change your goal' })} /></section>{months}</>
            ) : (
              <Suspense key={madeUp ? `made-up ${feePct}` : 'past'} fallback={<div role="status" className={`${CARD} grid gap-[16px] p-[16px]`}>{/* Kept in place while the other view is worked out. */}{madeUp || withinRange(goal.targetDate, localDayIso(new Date())) ? <MadeUpSwitch view={madeUp ? 'made-up' : 'past'} /> : null}<span className="sr-only">{madeUp ? 'Loading the range for your goal' : 'Loading the road to your goal'}</span><ChartOutline tall={176} /></div>}>
                {madeUp
                  ? <MadeUp goal={goal} amount={start.amount} names={uniqueNames(data.portfolio).length} feePct={feePct} beside={months} />
                  : <Road goal={goal} amount={start.amount} names={uniqueNames(data.portfolio).length} firstYears={params?.first === '10'} beside={months} />}
              </Suspense>
            )}
            {/* What they have now is in the title and starts the road, so its prices say where they are from and which close. */}
            {now.prices && 'amount' in start && !start.given ? <p data-goal-prices className="px-[4px] text-small text-ink-3">{now.prices}</p> : null}
            {now.note ? <p className="px-[4px] text-small text-ink-3">{leftOutNote(now.note, now.uncounted)}</p> : null}
            {path ? <p className="px-[4px] text-sub"><Link href="/goal/why" className={NOTICE_LINK}>{whyTitle(path)}</Link></p> : null}
            <p className="px-[4px] text-sub"><Link href="/goal/set" className={NOTICE_LINK}>Change your goal</Link></p>
          </>
        )}
        {saved.state !== 'signed_out' && data.mode === 'supabase' ? (
          // One tap down: the goal explained in pictures, and what each of the reader's two limits means.
          <ListCard label="Your goal explained">
            <PlainRow name="See it in six pictures" second={PICTURES_ROW_LINE} href={pictureHref(1)} chevron />
            <PlainRow name="Most in one share" second="What this limit means" href={limitHref('one-share')} chevron />
            <PlainRow name="Deepest fall you would sit through" second="What this limit means" href={limitHref('fall')} chevron />
          </ListCard>
        ) : null}
        {messages && data.mode === 'supabase' && data.lookAround !== true ? (
          <ListCard label="Your goal messages">
            <PlainRow name="Goal messages" second="What became of each idea" href="/goal/message" chevron />
          </ListCard>
        ) : null}
      </div>
    </AppShell>
  );
}
