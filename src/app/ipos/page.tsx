import { PageHeader } from '@/components/ScreenKitForms';
import { AppShell } from '@/components/AppShell';
import { NothingSyncedYet } from '@/components/DataUnavailable';
import { Notice } from '@/components/ScreenKit';
import { TryAgain } from '@/components/TryAgain';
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
          <PageHeader title="New listings" sub="Recent and coming listings" />
        )}
        {ipoData.source === 'unavailable' ? (
          // The render's failed frame, in its words: what could not be read, and that nothing stands in for it.
          <section aria-label="Data unavailable" className="space-y-3">
            <Notice kind="trouble" headline="Data unavailable" lines={['Lyra could not read the IPO calendar.', 'Nothing is shown in its place.']} />
            <TryAgain />
          </section>
        ) : ipoData.ipos.length === 0 ? (
          <NothingSyncedYet what="IPO listings" checkedAt={ipoData.updatedAt} next={{ href: '/calendar', label: 'Back to Calendar' }} />
        ) : (
          <IpoExplorer ipos={ipoData.ipos} source={ipoData.source} updatedAt={ipoData.updatedAt} />
        )}
      </div>
    </AppShell>
  );
}
