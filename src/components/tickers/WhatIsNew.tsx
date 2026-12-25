import { HeadlineRow, ListCard } from '@/components/ScreenKit';
import { readNewRows } from '@/components/tickers/read-new';
import type { NewItem } from '@/components/tickers/what-is-new';

/**
 * "What is new" as mockups/ticker-v3.html draws it (frame 1f): one dated list, newest first. Each row is what
 * happened (a contract says who bought and what for), its kind and day under it, the amount at the end where the source gave one, and it opens the
 * filing or the award on its source's own site. Kit pieces only.
 *
 * Three of the drawn kinds are read today: an insider's purchase, a US government contract and a scanned US name's
 * latest results. Deals and money raised have no source yet, so they have no row. The numbered tiles are the dots on the price
 * line, which come with the line; "Everything older" has nothing behind it yet. A card with no row is left out.
 */
export function WhatIsNewCard({ items }: { items: readonly NewItem[] }) {
  if (items.length === 0) return null;
  return (
    <div data-testid="ticker-what-is-new">
      <ListCard title="What is new">
        {items.map((item) => (
          <HeadlineRow key={item.id} title={item.title} meta={item.meta} href={item.href} external value={item.value} valueNote={item.value ? item.valueNote : undefined} />
        ))}
      </ListCard>
    </div>
  );
}

/**
 * Reads the name's sourced items when the page is opened and draws the card. Nothing is stored. The read is
 * for US names; any other name has none. A read that does not come back gives no rows, so the card is left
 * out: the read does not say which of the two happened.
 */
export async function WhatIsNew({ symbol }: { symbol: string }) {
  return <WhatIsNewCard items={await readNewRows(symbol)} />;
}
