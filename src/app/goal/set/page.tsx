import { AppShell } from '@/components/AppShell';
import { CURRENCY_FOR_GOAL_HREF, CurrencyNotSet } from '@/components/CurrencyNotSet';
import { DataUnavailable } from '@/components/DataUnavailable';
import { PageHeader } from '@/components/ScreenKitForms';
import { GoalSetup } from '@/components/goal/GoalSetup';
import { NoAccountGoal } from '@/components/goal/NoGoal';
import { getUserConstraints } from '@/lib/ai/user-context';
import { getDashboardData } from '@/lib/data';
import { goalNow, moneyUnread } from '@/lib/goal-now';
import { readSavedGoal } from '@/lib/goal-saved';
import { draftFrom } from '@/lib/goal-setup';
import { localDayIso } from '@/lib/local-day';

export const metadata = { title: 'Set a goal' };
export const dynamic = 'force-dynamic';

/** goal-setup-v3.html: what the reader is aiming for, and the growth it needs. */
export default async function SetGoalPage() {
  const [data, saved, constraints] = await Promise.all([getDashboardData(), readSavedGoal(), getUserConstraints().catch(() => null)]);
  const now = goalNow(data.portfolio, constraints, data.fx ?? null);
  const currency = constraints?.baseCurrency ?? null;
  // What they have now, when it is all in the account's currency and all of it was read.
  const haveNow = data.unavailable || now.currency !== currency ? null : now;
  const goal = saved.state === 'saved' ? saved.goal : null;
  return (
    <AppShell data={data}>
      <div className="mx-auto max-w-3xl space-y-[16px] pb-28 text-ink lg:max-w-[1160px] xl:pb-6">
        <PageHeader title="Set a goal" sub="Optional, and you can change it any time" backHref="/" />
        {saved.state === 'signed_out' || data.mode !== 'supabase' ? (
          <NoAccountGoal solo={data.mode === 'solo'} />
        ) : saved.state === 'unread' ? (
          <DataUnavailable what="your goal" />
        ) : constraints?.unread || moneyUnread(saved, currency) ? (
          <DataUnavailable what="your cash and currency" />
        ) : currency === null ? (
          <CurrencyNotSet leftOut="Choose it first, so your goal has one." href={CURRENCY_FOR_GOAL_HREF} />
        ) : (
          <GoalSetup
            initial={draftFrom({ goal, currency, haveNow, monthly: constraints?.monthlyContribution ?? null, figure: constraints?.goalTargetAmount ?? null })}
            currency={currency}
            today={localDayIso(new Date())}
            additionDay={goal?.additionDay ?? null}
            saved={goal !== null}
            haveNowNote={haveNow && !haveNow.empty ? haveNow.note : null}
            haveNowFrom={haveNow && !haveNow.empty ? (haveNow.prices ?? null) : null}
          />
        )}
      </div>
    </AppShell>
  );
}
