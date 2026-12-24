import { bookFor } from '@/lib/updates/book';
import { AppShell } from '@/components/AppShell';
import { Action, Notice, SourceLine } from '@/components/ScreenKit';
import { PageHeader } from '@/components/ScreenKitForms';
import { IntelligenceFeed } from '@/components/intelligence/IntelligenceFeed';
import { nameLines, oneName } from '@/components/intelligence/story-words';
import { NothingSyncedYet } from '@/components/DataUnavailable';
import { getDashboardData } from '@/lib/data';
import { demoDashboardData } from '@/lib/demo-data';
import { getIntelligenceLive } from '@/lib/intelligence-live';
import { savedZone } from '@/lib/local-day-server';

export const metadata = { title: 'News that matters' };

/**
 * The news on the names Lyra scans, as explore-intelligence.html draws it. The feed reads live worker rows
 * (the news snapshot and story counts); the labelled illustrative sample is only for a build with no
 * database. A failed read shows one red notice and nothing stale. `?name=` shows one name's stories; a
 * story opens on its own page, /intelligence/<story>.
 */
export default async function IntelligencePage({ searchParams }: { searchParams?: Promise<{ name?: string | string[] }> }) {
  const [data, intel, zone, query] = await Promise.all([
    getDashboardData(),
    getIntelligenceLive(),
    savedZone(),
    searchParams ?? Promise.resolve<{ name?: string | string[] }>({}),
  ]);
  // Try again on one name's stories comes back to that name.
  const name = oneName(query.name);

  return (
    <AppShell data={data}>
      <div className="mx-auto max-w-3xl space-y-[12px] pb-28 xl:pb-6">
        <PageHeader title="News that matters" sub={intel.source === 'unavailable' ? 'Could not load' : 'News on the names Lyra scans'} />
        {intel.source === 'unavailable' ? (
          <>
            <Notice kind="trouble" headline="This page did not load." lines={['Nothing is shown rather than something out of date.']} />
            <form action="/intelligence" method="get">
              {name ? <input type="hidden" name="name" value={name} /> : null}
              <Action quiet wide type="submit">Try again</Action>
            </form>
            {/* The render's failed frame ends on this line and the way to How it works. */}
            <SourceLine words="If a last good read is kept, it shows here with its time" />
          </>
        ) : intel.feed.length === 0 ? (
          <NothingSyncedYet what="news" />
        ) : (
          <IntelligenceFeed book={bookFor(data)} feed={intel.feed} hypeMap={intel.hypeMap} source={intel.source} updatedAt={intel.updatedAt}
            zone={zone} names={nameLines(demoDashboardData.tickers, data.tickers)} />
        )}
      </div>
    </AppShell>
  );
}
