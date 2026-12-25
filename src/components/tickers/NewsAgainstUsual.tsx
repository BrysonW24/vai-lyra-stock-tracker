import { ChevronDown } from 'lucide-react';
import { Action, HeadlineRow, ICON, Notice } from '@/components/ScreenKit';
import { ChartKeys, ChartOutline, FootDays, scaleFor } from '@/components/ScreenKitCharts';
import { dayWords, isCounted, newsAgainstUsual, noUsualWords, shortDayWords, storiesWords, usualWords, type NewsRead, type NewsWeek } from '@/lib/news/against-usual';
import { readCompanyDays, readWeekStories, type WeekStory } from '@/lib/news/read-against-usual';

const CARD = 'terminal-panel grid gap-[8px] rounded-panel p-[16px]';
const TITLE = <h2 className="text-body font-[650] text-ink">News this week</h2>;

/** What the card's place shows while the counts are read. */
export function NewsAgainstUsualLoading() {
  return (
    <section aria-label="News this week" aria-busy="true" data-testid="ticker-news-usual-loading" className={CARD}>
      {TITLE}
      <ChartOutline />
    </section>
  );
}

/**
 * Thirteen weeks of stories as columns, oldest first: this week in the series colour, the weeks before in grey, and
 * the usual week as a dashed line across them. A week read with no stories is a tick on the foot line; a week with a
 * day that was not read has no column at all. Silent: `label` says it.
 */
function WeekColumns({ weeks, usual, label }: { weeks: readonly NewsWeek[]; usual: number | null; label: string }) {
  const counts = weeks.flatMap((week) => (week.count === null ? [] : [week.count]));
  const { marks, top } = scaleFor(0, Math.max(1, usual ?? 0, ...counts));
  const y = (value: number) => ((top - value) / top) * 100;
  const step = 100 / weeks.length;
  const last = weeks.length - 1;
  return (
    <div className="pb-[24px] pr-[32px]">
      <div className="relative h-[96px]">
        <svg role="img" aria-label={label} viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible">
          {marks.map((mark) => (
            <line key={mark} x1="0" x2="100" y1={y(mark).toFixed(1)} y2={y(mark).toFixed(1)} className="stroke-line" strokeWidth={1} vectorEffect="non-scaling-stroke" />
          ))}
          {weeks.map((week, place) =>
            week.count === null ? null : (
              <rect
                key={week.to}
                data-week={week.to}
                data-stories={week.count}
                x={(place * step + step * 0.2).toFixed(2)}
                width={(step * 0.6).toFixed(2)}
                // A week with no stories keeps a tick, so it is not taken for a week that was not read.
                y={Math.min(y(week.count), 98).toFixed(1)}
                height={Math.max(100 - y(week.count), 2).toFixed(1)}
                className={place === last ? 'fill-series-1' : 'fill-line-strong'}
              />
            ),
          )}
          {usual === null ? null : (
            <line data-usual x1="0" x2="100" y1={y(usual).toFixed(1)} y2={y(usual).toFixed(1)} className="stroke-ink-3" strokeWidth={1.5} strokeDasharray="6 4" vectorEffect="non-scaling-stroke" />
          )}
        </svg>
        {marks.map((mark) => (
          <span key={mark} aria-hidden className="absolute left-full -translate-y-1/2 whitespace-nowrap pl-[10px] text-small tabular-nums text-ink-3" style={{ top: `${y(mark).toFixed(1)}%` }}>
            {mark}
          </span>
        ))}
        <FootDays days={[weeks[0]!, weeks[Math.floor(last / 2)]!, weeks[last]!].map((week) => shortDayWords(week.to))} />
      </div>
    </div>
  );
}

type Counted = Extract<NewsRead, { state: 'counted' }>;

/**
 * "News this week" on a stock's page, as mockups/news-against-usual-v3.html draws it: how many stories named the
 * company this week, against its own usual week. A count and nothing more: no colour for good or bad, no score, and
 * no word about the price. `stories` is the week's list, null when it could not be read.
 */
export function NewsAgainstUsualCard({ symbol, read, stories }: { symbol: string; read: Counted; stories: readonly WeekStory[] | null }) {
  if (read.count === null) {
    return (
      <section aria-label="News this week" data-testid="ticker-news-usual" className={CARD}>
        {TITLE}
        <div className="text-sub text-ink-2">
          <p>{`This week is not whole yet: ${read.daysRead} of 7 days read.`}</p>
          <p>No count is shown.</p>
        </div>
      </section>
    );
  }
  const words = `${storiesWords(read.count)}, ${usualWords(read.count, read.usual)}`;
  return (
    <section aria-label="News this week" data-testid="ticker-news-usual" className={CARD}>
      {TITLE}
      <p className="text-body text-ink-2">
        <b className="font-semibold text-ink">{storiesWords(read.count)}</b>
        {`, ${usualWords(read.count, read.usual)}`}
      </p>
      <WeekColumns weeks={read.weeks} usual={read.usual} label={`Stories that named ${symbol} in each of 13 weeks to ${dayWords(read.to)}: this week, ${words}`} />
      <ChartKeys label="What the chart shows" keys={[{ name: 'This week', slot: 0 }, ...(read.usual === null ? [] : [{ name: 'Usual week', slot: 'index' as const }])]} />
      {read.usual === null ? <div data-no-usual className="text-small text-ink-3">{noUsualWords(read).map((line) => <p key={line}>{line}</p>)}</div> : null}
      {read.count > 0 ? (
        <details className="group -mx-[16px] -mb-[16px] border-t border-line px-[16px]">
          <summary className="flex min-h-[52px] cursor-pointer list-none items-center justify-between gap-[12px] [&::-webkit-details-marker]:hidden">
            <span className="min-w-0">
              <span className="block text-body font-semibold text-ink">See the stories</span>
              {read.feeds.length > 0 ? <span className="block break-words text-xs text-ink-3">{read.feeds.join(', ')}</span> : null}
            </span>
            <ChevronDown aria-hidden size={ICON.small} strokeWidth={ICON.stroke} className="shrink-0 text-ink-3 group-open:rotate-180" />
          </summary>
          {stories === null ? (
            <p className="pb-[16px] text-sub text-ink-2">The stories could not be listed just now.</p>
          ) : (
            <ul aria-label={`This week's stories that name ${symbol}`}>
              {stories.map((story) => (
                <HeadlineRow key={story.id} title={story.title} meta={`${story.feeds.join(', ')} · ${dayWords(story.day)}`} href={story.href ?? undefined} external whole />
              ))}
            </ul>
          )}
        </details>
      ) : null}
    </section>
  );
}

/** The count could not be read, or has not been made for days: said, with no figure. */
function NewsUnread({ symbol, lastCounted }: { symbol: string; lastCounted: string | null }) {
  return (
    <section aria-label="News this week" data-testid="ticker-news-usual-unread" className="grid gap-[12px]">
      <Notice kind="trouble" headline="This week's news could not be read." lines={[...(lastCounted ? [`Last counted ${dayWords(lastCounted)}.`] : []), 'No count is shown.']} />
      <Action quiet href={`/tickers/${encodeURIComponent(symbol)}`} prefetch={false}>Try again</Action>
    </section>
  );
}

/**
 * Reads the daily counts when the page is opened and draws the card. A name that is not counted has no card, and
 * neither has a copy with no database or one where nothing has been counted yet: there is nothing to say there.
 */
export async function NewsAgainstUsual({ symbol }: { symbol: string }) {
  if (!isCounted(symbol)) return null;
  const days = await readCompanyDays();
  if (days === 'none') return null;
  if (days === 'unread') return <NewsUnread symbol={symbol} lastCounted={null} />;
  const read = newsAgainstUsual(symbol, days.rows, days.today);
  if (read.state === 'not-counted') return null;
  // Never counted at all is the first days after the count began, not a fault.
  if (read.state === 'stale') return read.lastCounted ? <NewsUnread symbol={symbol} lastCounted={read.lastCounted} /> : null;
  const stories = read.count ? await readWeekStories(symbol, read.to) : [];
  return <NewsAgainstUsualCard symbol={symbol} read={read} stories={stories} />;
}
