import { Suspense } from 'react';
import { HeadlineRow, ListCard } from '@/components/ScreenKit';
import type { FiledNote } from '@/components/tickers/filed-items';
import { dotsFor, readDoing } from '@/components/tickers/read-doing';
import { eventsNow, readEvents, type EventsRead } from '@/components/tickers/read-events';
import { readFiledNote, readNewRows, readRowsWithResults, resultsMayCome } from '@/components/tickers/read-new';
import type { NewItem } from '@/components/tickers/what-is-new';

/**
 * "What is new" as mockups/ticker-v3.html draws it (frame 1f): one dated list, newest first. Each row is what
 * happened (a contract says what was bought), its kind, buyer and day under it, the amount at the end where the source gave one, and it opens the
 * filing or the award on its source's own site. The words wrap and none are cut, and a contract's
 * amount goes on the small line, so its words have the full width. Kit pieces only.
 *
 * The drawn kinds read today: an insider's purchase, a US government contract, and a scanned US name's latest results,
 * deals and funding. `numbers` is the dot on the price line each
 * row starts with, by the row's id: a row without one keeps the space, and with none at all the rows start at the edge. "Everything older" ends the
 * card when the full list has something this card does not, and opens that list. `foot` is a quiet note under the last row. A card with no row and no note is left out.
 */
export function WhatIsNewCard({ items, numbers = {}, olderHref, foot }: { items: readonly NewItem[]; numbers?: Record<string, number>; olderHref?: string; foot?: string[] }) {
  if (items.length === 0 && !olderHref && !foot?.length) return null;
  const numbered = items.some((item) => numbers[item.id] !== undefined);
  return (
    <div data-testid="ticker-what-is-new">
      <ListCard title="What is new" foot={foot}>
        {items.map((item) => (
          <HeadlineRow key={item.id} number={numbered ? numbers[item.id] ?? null : undefined} title={item.title} meta={item.meta} href={item.href} external whole valueUnder={item.kind === 'contract'} value={item.value} valueNote={item.value ? item.valueNote : undefined} />
        ))}
        {olderHref ? <HeadlineRow number={numbered ? null : undefined} title="Everything older" href={olderHref} /> : null}
      </ListCard>
    </div>
  );
}

/**
 * Reads the name's sourced items when the page is opened and draws the card. Nothing is stored. The read is
 * for US names; any other name has none. A read that does not come back gives no rows, so the card is left
 * out: the read does not say which of the two happened. When the daily closes do not come back the rows have no numbers.
 * A name whose accounts were not kept shows its other rows at once, and its results join them when the page has read them.
 */
export async function WhatIsNew({ symbol }: { symbol: string }) {
  const [items, more, all, note] = await Promise.all([readNewRows(symbol), resultsMayCome(symbol), readEvents(symbol).catch(() => null), readFiledNote(symbol)]);
  const olderHref = olderPage(symbol, items, all);
  const numbers = items.length ? dotsFor(symbol, await readDoing(symbol), items).rows : {};
  const card = <WhatIsNewCard items={items} numbers={numbers} olderHref={olderHref} foot={under(note, items, olderHref)} />;
  return more ? <Suspense fallback={card}><WithResults symbol={symbol} numbers={numbers} olderBefore={olderHref} note={note} /></Suspense> : card;
}

/**
 * Results have no dot on the price line, so the other rows keep their numbers when it joins them. Older quarters came with
 * them, so the full list is looked at again. When that second look fails, in whole or in part, the first answer stands:
 * the row never goes away because a read did not come back.
 */
async function WithResults({ symbol, numbers, olderBefore, note }: { symbol: string; numbers: Record<string, number>; olderBefore?: string; note: FiledNote | null }) {
  const items = await readRowsWithResults(symbol);
  const all = await eventsNow(symbol).catch(() => null);
  const sure = all !== null && all.failed.length === 0 && !all.old;
  const olderHref = olderPage(symbol, items, all) ?? (sure ? undefined : olderBefore);
  return <WhatIsNewCard items={items} numbers={numbers} olderHref={olderHref} foot={under(note, items, olderHref)} />;
}

/** The note goes under the card's rows. Only "none found" is worth a card with no row in it. */
const under = (note: FiledNote | null, items: readonly NewItem[], olderHref: string | undefined) =>
  note && (note.alone || items.length > 0 || olderHref) ? note.lines : undefined;

/** The page of every event, when it has something this card does not. */
function olderPage(symbol: string, items: readonly NewItem[], all: EventsRead | null): string | undefined {
  const shown = new Set(items.map((item) => item.id));
  return all?.items.some((item) => !shown.has(item.id)) ? `/tickers/${encodeURIComponent(symbol)}/events` : undefined;
}
