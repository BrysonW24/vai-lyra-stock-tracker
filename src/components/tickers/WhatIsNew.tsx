import { Suspense } from 'react';
import { HeadlineRow, ListCard } from '@/components/ScreenKit';
import { dotsFor, readDoing } from '@/components/tickers/read-doing';
import { readNewRows, readRowsWithResults, resultsMayCome } from '@/components/tickers/read-new';
import type { NewItem } from '@/components/tickers/what-is-new';

/**
 * "What is new" as mockups/ticker-v3.html draws it (frame 1f): one dated list, newest first. Each row is what
 * happened (a contract says what was bought), its kind, buyer and day under it, the amount at the end where the source gave one, and it opens the
 * filing or the award on its source's own site. The words wrap and none are cut, and a contract's
 * amount goes on the small line, so its words have the full width. Kit pieces only.
 *
 * Three of the drawn kinds are read today: an insider's purchase, a US government contract and a scanned US name's
 * latest results. Deals and money raised have no source yet, so they have no row. `numbers` is the dot on the price line each
 * row starts with, by the row's id: a row without one keeps the space, and with none at all the rows start at the edge. "Everything older" has nothing behind it yet. A card with no row is left out.
 */
export function WhatIsNewCard({ items, numbers = {} }: { items: readonly NewItem[]; numbers?: Record<string, number> }) {
  if (items.length === 0) return null;
  const numbered = items.some((item) => numbers[item.id] !== undefined);
  return (
    <div data-testid="ticker-what-is-new">
      <ListCard title="What is new">
        {items.map((item) => (
          <HeadlineRow key={item.id} number={numbered ? numbers[item.id] ?? null : undefined} title={item.title} meta={item.meta} href={item.href} external whole valueUnder={Boolean(item.purpose)} value={item.value} valueNote={item.value ? item.valueNote : undefined} />
        ))}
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
  const [items, more] = await Promise.all([readNewRows(symbol), resultsMayCome(symbol)]);
  if (items.length === 0 && !more) return null;
  const numbers = items.length ? dotsFor(symbol, await readDoing(symbol), items).rows : {};
  const card = <WhatIsNewCard items={items} numbers={numbers} />;
  return more ? <Suspense fallback={card}><WithResults symbol={symbol} numbers={numbers} /></Suspense> : card;
}

/** Results have no dot on the price line, so the other rows keep their numbers when it joins them. */
async function WithResults({ symbol, numbers }: { symbol: string; numbers: Record<string, number> }) {
  return <WhatIsNewCard items={await readRowsWithResults(symbol)} numbers={numbers} />;
}
