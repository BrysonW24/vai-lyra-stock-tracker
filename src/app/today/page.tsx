import { AppShell } from '@/components/AppShell';
import { TodayView } from '@/components/today/TodayView';
import { getUserConstraints } from '@/lib/ai/user-context';
import { getCalendarEventsLive } from '@/lib/calendar-live';
import { getDashboardData } from '@/lib/data';
import { getSetupStatus } from '@/lib/setup-status';

export const metadata = { title: 'Today' };

export default async function TodayPage() {
  const [data, setupStatus, constraints, calendar] = await Promise.all([
    getDashboardData(),
    getSetupStatus(),
    getUserConstraints().catch(() => null),
    getCalendarEventsLive().catch(() => null),
  ]);

  return (
    <AppShell data={data}>
      <TodayView
        data={data}
        profile={{
          baseCurrency: constraints?.baseCurrency ?? null,
          // Cash in no known currency is left out, not counted as dollars.
          cash: constraints?.baseCurrency && typeof constraints.cashAvailable === 'number' ? constraints.cashAvailable : 0,
          monthlyContribution: constraints?.monthlyContribution ?? null,
          targetAmount: constraints?.goalTargetAmount ?? null,
          primaryGoal: constraints?.primaryGoal ?? null,
          riskComfort: constraints?.riskComfort ?? null,
          maxPositionPct: constraints?.maxPositionSizePct ?? null,
        }}
        events={calendar?.events ?? []}
        calendarSource={calendar?.source ?? 'sample'}
        calendarUnavailable={!calendar || calendar.unavailable}
        signedIn={setupStatus.signedIn}
        nowIso={new Date().toISOString()}
      />
    </AppShell>
  );
}
