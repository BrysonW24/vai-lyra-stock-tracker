import { bookFor } from '@/lib/updates/book';
import { AppShell } from '@/components/AppShell';
import { PageHeader } from '@/components/ScreenKitForms';
import { IntelligenceFeed } from '@/components/intelligence/IntelligenceFeed';
import { DataUnavailable, NothingSyncedYet } from '@/components/DataUnavailable';
import { getDashboardData } from '@/lib/data';
import { getIntelligenceLive } from '@/lib/intelligence-live';
import { savedZone } from '@/lib/local-day-server';

export const metadata = { title: 'News that matters' };

/**
 * Intelligence page - async server component wrapping the client feed, with a rotating
 * "Good to know" finance fact under the Intel banner. The feed reads live worker rows
 * (news_items / hype_scores). The labelled illustrative sample is only for a build with
 * no database; a failed or empty read says so.
 */
export default async function IntelligencePage() {
  const [data, intel, zone] = await Promise.all([getDashboardData(), getIntelligenceLive(), savedZone()]);

  return (
    <AppShell data={data}>
      <div className="mx-auto max-w-3xl space-y-3 pb-28 xl:pb-6">
        <div className="mb-3"><PageHeader title="News that matters" sub="News on the names Lyra scans." /></div>
        {intel.source === 'unavailable' ? (
          <DataUnavailable what="the news" />
        ) : intel.feed.length === 0 ? (
          <NothingSyncedYet what="news" />
        ) : (
          <IntelligenceFeed book={bookFor(data)} feed={intel.feed} hypeMap={intel.hypeMap} source={intel.source} updatedAt={intel.updatedAt} zone={zone} />
        )}
      </div>
    </AppShell>
  );
}
