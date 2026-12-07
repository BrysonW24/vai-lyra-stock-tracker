import { AppShell } from '@/components/AppShell';
import { DataUnavailable, NothingSyncedYet } from '@/components/DataUnavailable';
import { FundamentalsView } from '@/components/fundamentals/FundamentalsView';
import { getDashboardData } from '@/lib/data';
import { getFundamentalsLive } from '@/lib/fundamentals-live';

export const metadata = { title: 'Fundamentals' };

export default async function FundamentalsPage() {
  const [data, fundamentals] = await Promise.all([getDashboardData(), getFundamentalsLive()]);

  return (
    <AppShell data={data}>
      {fundamentals.unavailable ? (
        <DataUnavailable what="company fundamentals" />
      ) : fundamentals.reports.length === 0 ? (
        <NothingSyncedYet what="company fundamentals" />
      ) : (
        <FundamentalsView reports={fundamentals.reports} source={fundamentals.source} updatedAt={fundamentals.updatedAt} />
      )}
    </AppShell>
  );
}
