import { AppShell } from '@/components/AppShell';
import { CurrencyNotSet } from '@/components/CurrencyNotSet';
import { DataUnavailable } from '@/components/DataUnavailable';
import { PageHeader } from '@/components/ScreenKitForms';
import { GoalSetup } from '@/components/goal/GoalSetup';
import { NoGoalYet } from '@/components/goal/RoadViews';
import { getUserConstraints } from '@/lib/ai/user-context';
import { getDashboardData } from '@/lib/data';
import { getFxRatesLive } from '@/lib/market-context-live';
import { goalNow } from '@/lib/goal-now';
import { readSavedGoal } from '@/lib/goal-road-read';
import { draftFrom } from '@/lib/goal-setup';
import { localDayIso } from '@/lib/local-day';

export const metadata = { title: 'Set a goal' };
export const dynamic = 'force-dynamic';

/** goal-setup-v3.html: what the reader is aiming for, and the growth it needs. */
export default async function SetGoalPage() {
  const [data, saved, constraints, fx] = await Promise.all([getDashboardData(), readSavedGoal(), getUserConstraints().catch(() => null), getFxRatesLive().catch(() => null)]);
  const now = goalNow(data.portfolio, constraints, fx);
  const currency = constraints?.baseCurrency ?? null;
  const goal = saved.state === 'saved' ? saved.goal : null;
  return (
    <AppShell data={data}>
      <div className="mx-auto max-w-3xl space-y-[16px] pb-28 text-ink lg:max-w-[1160px] xl:pb-6">
        <PageHeader title="Set a goal" sub="Optional, and you can change it any time" backHref={goal ? '/goal' : '/'} />
        {saved.state === 'signed_out' ? (
          <section className="terminal-panel rounded-panel"><NoGoalYet line="Sign in to set a goal" button="Sign in" href="/auth/login" /></section>
        ) : saved.state === 'unread' ? (
          <DataUnavailable what="your goal" />
        ) : currency === null ? (
          <CurrencyNotSet leftOut="Choose it first, so your goal has one." />
        ) : (
          <GoalSetup
            initial={draftFrom({ goal, currency, haveNow: data.unavailable || now.currency !== currency ? null : now, monthly: constraints?.monthlyContribution ?? null, figure: constraints?.goalTargetAmount ?? null })}
            currency={currency}
            today={localDayIso(new Date())}
            additionDay={goal?.additionDay ?? null}
            saved={goal !== null}
          />
        )}
      </div>
    </AppShell>
  );
}
