import { PageHeader } from '@/components/ScreenKitForms';
import { AppShell } from '@/components/AppShell';
import { DataUnavailable, NothingSyncedYet } from '@/components/DataUnavailable';
import { SourceLink } from '@/components/SourceLink';
import { IpoExplorer } from '@/components/ipos/IpoExplorer';
import { getDashboardData } from '@/lib/data';
import { getIposLive } from '@/lib/ipos-live';

export const metadata = { title: 'New listings' };
// Applies to the statically-cacheable DEMO render only: configured deploys are
// per-request dynamic because the Supabase server client reads cookies() (which also
// means every live request sees the nightly Finnhub sync immediately).
export const revalidate = 3600;

export default async function IposPage() {
  const [data, ipoData] = await Promise.all([getDashboardData(), getIposLive()]);

  return (
    <AppShell data={data}>
      <div className="space-y-3 pb-28 xl:pb-6">
        {(ipoData.source === 'unavailable' || !ipoData.ipos.length) && (
          <PageHeader title="New listings" sub="Recent and upcoming IPOs." />
        )}
        {ipoData.source === 'unavailable' ? (
          <DataUnavailable what="the IPO calendar" />
        ) : ipoData.ipos.length === 0 ? (
          <NothingSyncedYet what="IPO listings" checkedAt={ipoData.updatedAt} next={{ href: '/calendar', label: 'Back to Calendar' }} />
        ) : (
          <>
            {ipoData.source !== 'sample' && ipoData.updatedAt && <SourceLink name="Finnhub IPO calendar" href="https://finnhub.io/docs/api/ipo-calendar" readAt={ipoData.updatedAt} />}
            <IpoExplorer ipos={ipoData.ipos} source={ipoData.source} updatedAt={ipoData.updatedAt} />
          </>
        )}
      </div>
    </AppShell>
  );
}
