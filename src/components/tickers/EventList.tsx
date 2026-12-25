import { EmptyState, HeadlineRow, ListCard, Notice, SourceLine } from '@/components/ScreenKit';
import { TryAgain } from '@/components/TryAgain';
import { localDayIso } from '@/lib/local-day';
import type { EventsRead } from './read-events';
import { dayWords, sourcesOf, type NewItem } from './what-is-new';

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

/** What did not load, and Try again, which asks for the whole page again. */
function Trouble({ headline, line }: { headline: string; line: string }) {
  return (
    <>
      <Notice kind="trouble" headline={headline} lines={[line]} />
      <TryAgain />
    </>
  );
}

/**
 * The full list behind "Everything older" (mockups/ticker-v3.html, frame 1f, whose notes say it "opens the full list
 * of events"). The list itself is not drawn, so it is the same rows as What is new, a card a year. Kit pieces only.
 * While the results are still being read (`waiting`) the other rows are here to use. A kind that did not load is named, with
 * Try again, and results kept from before are shown with the day they were read.
 */
export function EventList({ symbol, items, failed, cut, resultsReadAt, resultsOld, waiting = false }: EventsRead & { symbol: string; waiting?: boolean }) {
  const sources = sourcesOf(items);
  const missing = waiting ? failed.filter((kind) => kind !== 'results') : failed;
  const old = !waiting && resultsOld && resultsReadAt ? `The results here were read on ${dayWords(localDayIso(new Date(resultsReadAt)))}.` : null;
  // The results come last, so what is said of them alone goes under the list: a row is never pushed from under a finger.
  const onlyResults = missing.length > 0 && missing.every((kind) => kind === 'results');
  const trouble = missing.length > 0 ? <Trouble headline={`${listed(missing)} did not load.`} line="They are missing here, not empty." /> : null;
  return (
    <>
      {onlyResults ? null : trouble}
      {items.length === 0 && missing.length === 0 && !old && !waiting ? (
        <EmptyState line={`Nothing stored about ${symbol} yet`} second="Lyra lists insider purchases, US government contracts and results here." />
      ) : null}
      {byYear(items).map(({ year, items: rows }) => (
        <ListCard key={year} title={year}>
          {rows.map((item) => (
            <HeadlineRow key={item.id} title={item.title} meta={item.meta} href={item.href} external whole valueUnder={Boolean(item.purpose)} value={item.value} valueNote={item.valueNote} />
          ))}
        </ListCard>
      ))}
      {waiting ? <p role="status" className="px-[4px] text-xs text-ink-3">Reading the latest results.</p> : null}
      {onlyResults ? trouble : null}
      {old && missing.length === 0 ? <Trouble headline="The newest results did not load." line={old} /> : null}
      {old && missing.length > 0 ? <p className="px-[4px] text-xs text-ink-3">{old}</p> : null}
      {cut ? <p className="px-[4px] text-xs text-ink-3">Only the newest of each kind are listed.</p> : null}
      <SourceLine source={sources.length > 0 ? sources.join(' · ') : undefined} />
    </>
  );
}
