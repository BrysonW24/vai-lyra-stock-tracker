import { Action, GroupLabel, HeadlineRow, ListCard, Notice, SourceLine } from '@/components/ScreenKit';
import { safeSourceUrl } from '@/components/SourceLink';
import { nameHref, namesWord, readWords, storyHref } from '@/components/intelligence/story-words';
import type { IntelligenceItem } from '@/lib/intelligence';

/** How many names an opened story lists before Show all, as the render draws it. */
export const NAMES_AT_FIRST = 4;

/**
 * One story, as the second frame of explore-intelligence.html draws it: the headline and how many names it
 * is tagged to, its summary, the names with their company and group, and the way to the article itself.
 */
export function IntelligenceStory({
  item,
  source,
  names,
  allNames = false,
  updatedAt = null,
  zone,
  name = null,
  fromTicker = false,
}: {
  item: IntelligenceItem;
  source: 'live' | 'sample';
  /** Each name's second line, "NVIDIA · Semiconductors". */
  names: Record<string, string>;
  /** Every name, after Show all. */
  allNames?: boolean;
  /** When the news was last read, for a story with no time of its own. */
  updatedAt?: string | null;
  zone: string;
  /** The name the feed was on when the story was opened, kept through Show all. */
  name?: string | null;
  /** Opened from that name's own page, kept through Show all so Back still returns there. */
  fromTicker?: boolean;
}) {
  const tickers = item.tickers;
  const listed = allNames ? tickers : tickers.slice(0, NAMES_AT_FIRST);
  const summary = item.summary && item.summary !== item.headline ? item.summary : null;
  // Only a real web address is linked, as SourceLink does: anything else is not a link at all.
  const link = source === 'live' ? safeSourceUrl(item.sourceUrl) : null;
  const readAt = item.sourceReadAt ?? updatedAt;
  const read = readAt ? readWords(readAt, zone) : '';
  const words =
    source === 'sample'
      ? 'A sample headline, not real news'
      : [read ? `Read ${read}` : 'News: Finnhub', link ? '' : 'No link stored for this story'].filter(Boolean).join(' · ');

  return (
    <div className="space-y-[12px]">
      {source === 'sample' ? <Notice kind="caution" headline="Sample headlines." lines={['Not real news.']} /> : null}
      <section className="terminal-panel rounded-panel p-[16px]" aria-label="The story">
        <h2 className="text-body font-semibold text-ink">{item.headline}</h2>
        {tickers.length ? <p className="mt-[2px] text-sub text-ink-2">Tagged to {namesWord(tickers.length)} Lyra scans.</p> : null}
        {summary ? <p className="mt-[8px] text-sub text-ink-2">{summary}</p> : null}
      </section>
      {listed.length ? (
        <>
          <GroupLabel>Names in this story</GroupLabel>
          <ListCard label="Names in this story">
            {listed.map((symbol) => (
              <HeadlineRow key={symbol} symbol={symbol} title={symbol} meta={names[symbol]} href={nameHref(symbol)} />
            ))}
          </ListCard>
          {listed.length < tickers.length ? <Action quiet wide href={storyHref(item.id, name, true, fromTicker)}>Show all {tickers.length}</Action> : null}
        </>
      ) : null}
      {link ? <Action wide href={link} external>Read at {item.sourceName}</Action> : null}
      <SourceLine words={words} />
    </div>
  );
}
