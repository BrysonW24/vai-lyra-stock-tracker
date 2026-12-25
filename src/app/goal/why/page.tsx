import { Suspense } from 'react';
import { AppShell } from '@/components/AppShell';
import { DataUnavailable } from '@/components/DataUnavailable';
import { SourceLine } from '@/components/ScreenKit';
import { PageHeader } from '@/components/ScreenKitForms';
import { GoalWhyFirstDay, GoalWhyOutline, GoalWhyView, todayRows, type TodayRow } from '@/components/goal/GoalWhy';
import { NoAccountGoal, NoGoalYet } from '@/components/goal/NoGoal';
import { NothingToDraw } from '@/components/goal/RoadViews';
import { getUserConstraints } from '@/lib/ai/user-context';
import { getDashboardData } from '@/lib/data';
import { pathLines, standingOn } from '@/lib/goal';
import { goalNow, leftOutNote, moneyUnread, roadStart } from '@/lib/goal-now';
import { readGoalMonths } from '@/lib/goal-months-read';
import { readSavedGoal } from '@/lib/goal-saved';
import { firstLookOf, pathNow, pathRestarted, sinceWords, whyTitle, type GoalWhy } from '@/lib/goal-why';
import { readGoalWhy } from '@/lib/goal-why-read';
import { localDayIso } from '@/lib/local-day';
import { markSourceWords } from '@/lib/mark-price';

export const metadata = { title: 'Why you are ahead or behind' };
export const dynamic = 'force-dynamic';

const CARD = 'terminal-panel rounded-panel';
const NOTHING_SAVED = ['Nothing is saved in Lyra yet.', 'Add your holdings or your cash to see where you stand.'];

async function Reason({ rows, note, prices, ...asked }: Parameters<typeof readGoalWhy>[0] & { rows: Record<string, TodayRow>; note: string | null; prices: string | null }) {
  const why = await readGoalWhy(asked);
  return (
    <>
      <GoalWhyView why={why} rows={rows} note={note} />
      <SourceLine lines={[prices, ...behindTheReason(why)].flatMap((text) => (text ? [{ text }] : []))} />
    </>
  );
}

/** Where the past closes and the index moves are from. Neither is drawn when a share could not be read. */
function behindTheReason({ shares, indexes }: GoalWhy): Array<string | null> {
  if ('unread' in shares) return [];
  const read = indexes.flatMap(({ name, day, open = false }) => (day ? [{ market: name, day, open }] : []));
  return [
    shares.shares.length > 0 ? 'Past closes: Yahoo Finance' : null,
    markSourceWords(read, undefined, 'Indexes: Yahoo Finance'),
    read.length > 0 ? 'Index moves leave out dividends' : null,
  ];
}

/** Why the reader is ahead of or behind their own path (goal-why-b-v3.html). Personal only: signed out and in Solo there is no goal. */
export default async function GoalWhyPage() {
  const [data, saved, constraints, kept] = await Promise.all([getDashboardData(), readSavedGoal(), getUserConstraints().catch(() => null), readGoalMonths()]);
  const today = localDayIso(new Date());
  const fx = data.fx ?? null;
  // The same total Home and Your goal stand on.
  const now = goalNow(data.portfolio, constraints, fx);
  const goal = saved.state === 'saved' && data.mode === 'supabase' ? saved.goal : null;
  const unread = moneyUnread(saved, constraints?.baseCurrency ?? null);
  const start = goal && !unread ? roadStart(goal, now) : null;
  const path = goal && start && 'amount' in start && !start.given && !data.unavailable ? pathNow(goal, today, start.amount) : null;
  const months = kept?.months ?? null;
  // Reached, or past its date: the goal's own words for it.
  const noPath = goal && start && 'amount' in start && !path ? pathLines(standingOn(goal, today, start.amount)) : [];
  return (
    <AppShell data={data}>
      <div className="mx-auto max-w-3xl space-y-[16px] pb-28 text-ink lg:max-w-[1160px] xl:pb-6">
        <PageHeader title={path ? whyTitle(path) : 'Why you are ahead or behind'} sub={goal && path ? sinceWords(path, pathRestarted(goal, months)) : undefined} backHref="/goal" />
        {saved.state === 'signed_out' || data.mode !== 'supabase' ? (
          <NoAccountGoal solo={data.mode === 'solo'} />
        ) : saved.state === 'none' ? (
          <section className={CARD}><NoGoalYet /></section>
        ) : !goal || !start || data.unavailable ? (
          <DataUnavailable what={!goal ? 'your goal' : unread ? 'your cash and currency' : 'your holdings'} />
        ) : path?.firstDay ? (
          <GoalWhyFirstDay path={path} assumes={firstLookOf(goal, path)} today={today} />
        ) : path ? (
          // Where they stand is known already. The closes behind the reason are read under it.
          <Suspense fallback={<GoalWhyOutline />}>
            <Reason goal={goal} path={path} months={months} holdings={data.portfolio} fx={fx} today={today} rows={todayRows(data.portfolio, data.signals)} note={leftOutNote(now.note, now.uncounted)} prices={now.prices ?? null} />
          </Suspense>
        ) : (
          <section className={CARD}>
            {'lines' in start ? (
              <NothingToDraw lines={[start.lines[0]!, 'So there is nothing to compare with your path.']} {...(start.fix === 'holdings' ? { button: 'Open your holdings', href: '/holdings' } : { button: 'Change your goal' })} />
            ) : start.given ? (
              <NothingToDraw lines={NOTHING_SAVED} button="Open your holdings" href="/holdings" />
            ) : (
              <NothingToDraw lines={noPath.length ? noPath : ['Your goal has no path to compare with yet.']} button="Back to your goal" href="/goal" />
            )}
          </section>
        )}
        {/* Reached, or past its date: said from the total, so the total's prices are dated here too. */}
        {noPath.length > 0 && now.prices ? <SourceLine source={now.prices} /> : null}
      </div>
    </AppShell>
  );
}
