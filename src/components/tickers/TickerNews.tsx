import { DataMark } from '@/components/phone/DataLabel';
import { CardLoadFailure } from '@/components/CardErrorBoundary';
import { HeadlineRow, ListCard } from '@/components/ScreenKit';
import { Sentences } from '@/components/Sentences';
import { safeSourceUrl } from '@/components/SourceLink';
import { storyHref } from '@/components/intelligence/story-words';
import type { TickerIntelProps } from '@/components/tickers/TickerInsightsPanel';

/** At most this many stories for the name, newest first, as the render draws. Older ones are on the news page. */
const MOST = 3;
const TITLE = 'In the news';

const NEW_YORK = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true });

/**
 * When a story came out, on New York's clock, as the render writes it: "23 Dec, 2:20pm". Put together from the
 * parts, so the words do not change with the machine's own date style. Null for a time that cannot be read.
 */
export function newYorkTime(iso: string): string | null {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return null;
  const part = Object.fromEntries(NEW_YORK.formatToParts(at).map(({ type, value }) => [type, value]));
  return `${part.day} ${part.month}, ${part.hour}:${part.minute}${(part.dayPeriod ?? '').toLowerCase()}`;
}

/**
 * In the news on the stock page, as mockups/ticker-v3.html draws it (frame 1e): the three newest stories tagged
 * for the name, each with its outlet and when it came out in New York, each opening at the outlet. Only a real
 * web address is ever linked: a story stored with none, or with something that is not one, opens Lyra's own
 * story page instead. A company whose news was read and has no story says so, with the days read; the card is not
 * drawn for a name whose news was never read, or when there is no live feed; when the read failed it says so in one line with Try again. Sample stories
 * show only on the demo tour, each one marked; a live page never borrows them. The count of stories ("14 stories
 * today, usually 3") is not drawn: nothing keeps one yet.
 */
export function TickerNews({ signal, news, newsSource, newsReadAt, pageMode }: TickerIntelProps) {
  if (newsSource === 'unavailable') {
    return (
      <div data-testid="ticker-news">
        <ListCard title={TITLE}>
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
  if (stories.length === 0) {
    const read = newsReadAt && !sample ? newYorkTime(newsReadAt) : null;
    if (!read) return null;
    return (
      <div data-testid="ticker-news">
        <ListCard title={TITLE}>
          <li className="py-[12px] text-sub text-ink-2">
            <Sentences plain headline={`No story Lyra read names ${signal.symbol} in the 7 days to ${read}, New York time.`} lines={['A story counts only when it names the company.']} />
          </li>
        </ListCard>
      </div>
    );
  }
  return (
    <div data-testid="ticker-news">
      <ListCard title={TITLE}>
        {stories.map((story) => {
          const outlet = safeSourceUrl(story.sourceUrl);
          const when = newYorkTime(story.publishedAt);
          return (
            <HeadlineRow
              key={story.id}
              title={story.headline}
              meta={
                <>
                  {story.sourceName}
                  {when ? (
                    <>
                      {' · '}
                      <time dateTime={story.publishedAt} title="New York time">
                        {when}
                      </time>
                    </>
                  ) : null}
                  {sample ? (
                    <>
                      {' '}
                      <DataMark kind="sample" />
                    </>
                  ) : null}
                </>
              }
              href={outlet ?? storyHref(story.id, signal.symbol, false, true)}
              external={outlet !== null}
            />
          );
        })}
      </ListCard>
    </div>
  );
}
