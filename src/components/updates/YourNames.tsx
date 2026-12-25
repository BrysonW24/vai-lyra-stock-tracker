'use client';

import { useEffect, useState } from 'react';
import { Eye } from 'lucide-react';
import { Action, EmptyState, ListCard, PlainRow, TickerRow } from '@/components/ScreenKit';
import { Spark, oneScale, percentFromStart } from '@/components/ScreenKitCharts';
import type { DatedClose } from '@/lib/live-signals';
import { loadLocalHoldings, PORTFOLIO_CHANGED_EVENT } from '@/lib/local-portfolio';
import { loadLocalWatchlist, WATCHLIST_CHANGED_EVENT } from '@/lib/local-watchlist';
import { namesCount, sideOf, yourNames, type NameQuote } from '@/lib/updates/your-names';

interface Book {
  held: string[];
  watched: string[];
}

interface YourNamesProps {
  /** `account`: the names are in `held` and `watched`. `device`: they are kept in this browser. `none`: there is no book. */
  book: 'account' | 'device' | 'none';
  held?: string[];
  watched?: string[];
  quotes: Record<string, NameQuote>;
  /** 30-day closes by symbol, for the small line in a row. A name with none stands without one. */
  lines?: Record<string, DatedClose[]>;
  /** The lines are still being read: each row keeps a line's space, so nothing moves when they arrive. */
  pending?: boolean;
}

const NO_NAMES: Book = { held: [], watched: [] };

/**
 * The reader's own names, second on Updates, straight after the pulse (updates-one-read-b-v3.html).
 * A book kept on the device is read here and never sent anywhere. With no names it is one row to add them.
 */
export function YourNames({ book, held, watched, quotes, lines = {}, pending = false }: YourNamesProps) {
  const [device, setDevice] = useState<Book | null>(null);
  useEffect(() => {
    if (book !== 'device') return;
    const read = () => setDevice({ held: loadLocalHoldings().map((holding) => holding.symbol), watched: loadLocalWatchlist().map((row) => row.symbol) });
    read();
    window.addEventListener(PORTFOLIO_CHANGED_EVENT, read);
    window.addEventListener(WATCHLIST_CHANGED_EVENT, read);
    return () => {
      window.removeEventListener(PORTFOLIO_CHANGED_EVENT, read);
      window.removeEventListener(WATCHLIST_CHANGED_EVENT, read);
    };
  }, [book]);

  const mine = book === 'device' ? device : book === 'account' ? { held: held ?? [], watched: watched ?? [] } : NO_NAMES;
  // The device's book is read after the first paint: until then the card is not drawn, so it never flashes empty.
  if (!mine) return null;
  const { rows, total } = yourNames(mine.held, mine.watched, quotes);

  if (total === 0) {
    return (
      <ListCard title="Your names">
        <li>
          <EmptyState icon={Eye} group="research" line="Add a holding or a watched name" action={<Action href="/watchlist">Add a name</Action>} />
        </li>
      </ListCard>
    );
  }

  const lineOf = (symbol: string) => {
    const closes = lines[symbol]?.map(({ close }) => close) ?? [];
    return closes.filter((close) => close !== null).length > 1 ? percentFromStart(closes) : null;
  };
  const range = oneScale(rows.map((row) => lineOf(row.symbol) ?? undefined));
  const drawn = rows.some((row) => lineOf(row.symbol));
  return (
    <ListCard title="Your names">
      {rows.length > 0 ? (
        <li className="pb-[6px] text-xs text-ink-3">
          {namesCount(rows)}
          {/* The small line is dropped under 360px wide (Spark), so the words that name its span go with it. */}
          {drawn ? <span className="max-[359px]:hidden"> · lines show 30 days</span> : null}
        </li>
      ) : (
        <li className="py-[10px] text-sub text-ink-2">No price was read for your names at this close.</li>
      )}
      {rows.map((row) => {
        const line = lineOf(row.symbol);
        return (
          <TickerRow
            key={row.symbol}
            symbol={row.symbol}
            company={row.held ? row.company : 'Watching'}
            value={row.price}
            sub={row.moveText}
            subTone={sideOf(row.move)}
            href={`/tickers/${encodeURIComponent(row.symbol)}`}
            prefetch={false}
            spark={line ? <Spark values={line} range={range} /> : pending ? <span aria-hidden data-outline className="block h-[24px] w-[44px] shrink-0 rounded-[4px] bg-line max-[359px]:hidden" /> : undefined}
          />
        );
      })}
      {total > rows.length ? (
        <PlainRow tall chevron name="All your names" second={`${total} held or watched`} href={mine.held.length > 0 ? '/portfolio' : '/watchlist'} />
      ) : null}
    </ListCard>
  );
}
