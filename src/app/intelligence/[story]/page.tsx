import { AppShell } from '@/components/AppShell';
import { Action, Notice } from '@/components/ScreenKit';
import { PageHeader } from '@/components/ScreenKitForms';
import { IntelligenceStory } from '@/components/intelligence/IntelligenceStory';
import { FROM_TICKER, dayName, nameHref, nameLines, oneName, storyHref, timeOf } from '@/components/intelligence/story-words';
import { getDashboardData } from '@/lib/data';
import { demoDashboardData } from '@/lib/demo-data';
import { getIntelligenceLive } from '@/lib/intelligence-live';
import { DEFAULT_DAY_ZONE, localDayIso } from '@/lib/local-day';
import { savedZone } from '@/lib/local-day-server';

export const metadata = { title: 'Story' };

interface StoryQuery {
  names?: string | string[];
  name?: string | string[];
  from?: string | string[];
}

/**
 * One story from the news read, opened from /intelligence: the second frame of explore-intelligence.html.
 * It reads the same news as the feed, so a story older than the read says so rather than showing nothing.
 * Opened from one name's stories (?name=NVDA), its back arrow, Show all and Try again keep that name: in the
 * iOS shell the arrow is the only way back. Opened from the name's own page (&from=ticker), the arrow returns there.
 */
export default async function IntelligenceStoryPage({
  params,
  searchParams,
}: {
  params: Promise<{ story: string }>;
  searchParams?: Promise<StoryQuery>;
}) {
  const [{ story }, query, data, intel, saved] = await Promise.all([
    params,
    searchParams ?? Promise.resolve<StoryQuery>({}),
    getDashboardData(),
    getIntelligenceLive(),
    savedZone(),
  ]);
  const zone = saved ?? DEFAULT_DAY_ZONE;
  const name = oneName(query.name);
  const allNames = query.names === 'all';
  const fromTicker = name !== null && query.from === FROM_TICKER;
  // The address may arrive encoded or not; a story's own id is letters, digits and dashes either way.
  const item = intel.source === 'unavailable' ? undefined : intel.feed.find((entry) => entry.id === story || encodeURIComponent(entry.id) === story);
  const time = item ? timeOf(item.publishedAt, zone) : '';
  const sub = item
    ? `${item.sourceName} · ${dayName(localDayIso(new Date(item.publishedAt), zone))}${time ? `, ${time}` : ''}`
    : intel.source === 'unavailable' ? 'Could not load' : 'Not in the latest read';

  return (
    <AppShell data={data}>
      <div className="mx-auto max-w-3xl space-y-[12px] pb-28 xl:pb-6">
        {fromTicker ? (
          <PageHeader title="Story" sub={sub} backHref={`/tickers/${encodeURIComponent(name)}`} backPrefetch={false} />
        ) : (
          <PageHeader title="Story" sub={sub} backHref={name ? nameHref(name) : '/intelligence'} />
        )}
        {intel.source === 'unavailable' ? (
          <>
            <Notice kind="trouble" headline="This page did not load." lines={['Nothing is shown rather than something out of date.']} />
            {/* A get form drops its action's own query, so the name and Show all ride as fields. */}
            <form action={storyHref(story)} method="get">
              {name ? <input type="hidden" name="name" value={name} /> : null}
              {fromTicker ? <input type="hidden" name="from" value={FROM_TICKER} /> : null}
              {allNames ? <input type="hidden" name="names" value="all" /> : null}
              <Action quiet wide type="submit">Try again</Action>
            </form>
          </>
        ) : item ? (
          <IntelligenceStory item={item} source={intel.source} names={nameLines(demoDashboardData.tickers, data.tickers)}
            allNames={allNames} name={name} fromTicker={fromTicker} updatedAt={intel.updatedAt} zone={zone} />
        ) : (
          <Notice kind="caution" headline="This story is not in the latest read." lines={['Lyra keeps the newest stories, so an older one drops off.']} />
        )}
      </div>
    </AppShell>
  );
}
