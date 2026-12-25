import { EmptyState, HeadlineRow, ListCard, Notice, SourceLine } from '@/components/ScreenKit';
import type { EventsRead } from './read-events';
import { sourcesOf, type NewItem } from './what-is-new';

/** The rows under the year each happened in, newest first, since a row gives its day and no year. */
export function byYear(items: readonly NewItem[]): { year: string; items: NewItem[] }[] {
  const years: { year: string; items: NewItem[] }[] = [];
  for (const item of items) {
    const year = item.day.slice(0, 4);
    if (years.at(-1)?.year !== year) years.push({ year, items: [] });
    years.at(-1)!.items.push(item);
  }
  return years;
}

/** "Insider purchases, contracts and results". */
const listed = (kinds: readonly string[]) => [kinds.slice(0, -1).join(', '), kinds.at(-1)].filter(Boolean).join(' and ').replace(/^./, (c) => c.toUpperCase());

/**
 * The full list behind "Everything older" (mockups/ticker-v3.html, frame 1f, whose notes say it "opens the full list
 * of events"). The list itself is not drawn, so it is the same rows as What is new, a card a year. Kit pieces only.
 */
export function EventList({ symbol, items, failed, cut }: EventsRead & { symbol: string }) {
  const sources = sourcesOf(items);
  return (
    <>
      {failed.length > 0 ? <Notice kind="trouble" headline={`${listed(failed)} did not load.`} lines={['They are missing here, not empty.']} /> : null}
      {items.length === 0 && failed.length === 0 ? (
        <EmptyState line={`Nothing stored about ${symbol} yet`} second="Lyra lists insider purchases, US government contracts and results here." />
      ) : null}
      {byYear(items).map(({ year, items: rows }) => (
        <ListCard key={year} title={year}>
          {rows.map((item) => (
            <HeadlineRow key={item.id} title={item.title} meta={item.meta} href={item.href} external whole valueUnder={item.kind === 'contract'} value={item.value} valueNote={item.valueNote} />
          ))}
        </ListCard>
      ))}
      {cut ? <p className="px-[4px] text-xs text-ink-3">Only the newest of each kind are listed.</p> : null}
      <SourceLine source={sources.length > 0 ? sources.join(' · ') : undefined} />
    </>
  );
}
