import { DataMark } from '@/components/phone/DataLabel';
import { CardLoadFailure } from '@/components/CardErrorBoundary';
import { HeadlineRow, ListCard } from '@/components/ScreenKit';
import { storyHref } from '@/components/intelligence/story-words';
import type { TickerIntelProps } from '@/components/tickers/TickerInsightsPanel';
import { relativeTime } from '@/lib/format';

/** At most this many stories for the name, newest first, as the render draws. Older ones are on the news page. */
const MOST = 2;

/**
 * News on the ticker page, as mockups/ticker.html draws it: each story's headline, its source and age, and the
 * chevron into Lyra's own story page, which has the summary and the link out, and whose Back returns here. Lyra-comms ruling 8 (15 Dec 2026): the card is not drawn when nothing is
 * tagged for the name or there is no live feed; when the read failed it says so in one line with Try again.
 * Sample stories show only on the demo tour, each one marked; a live page never borrows them.
 */
export function TickerNews({ signal, news, newsSource, pageMode }: TickerIntelProps) {
  if (newsSource === 'unavailable') {
    return (
      <div data-testid="ticker-news">
        <ListCard title="News">
          <li className="py-[12px]">
            <CardLoadFailure message="News did not load." />
          </li>
        </ListCard>
      </div>
    );
  }
  const sample = newsSource === 'sample';
  if (sample && pageMode !== 'demo') return null;
  const stories = news
    .filter((item) => item.tickers.includes(signal.symbol))
    .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt))
    .slice(0, MOST);
  if (stories.length === 0) return null;
  return (
    <div data-testid="ticker-news">
      <ListCard title="News">
        {stories.map((story) => (
          <HeadlineRow
            key={story.id}
            title={story.headline}
            meta={
              <>
                {story.sourceName} · {relativeTime(story.publishedAt)}
                {sample ? (
                  <>
                    {' '}
                    <DataMark kind="sample" />
                  </>
                ) : null}
              </>
            }
            href={storyHref(story.id, signal.symbol, false, true)}
          />
        ))}
      </ListCard>
    </div>
  );
}
