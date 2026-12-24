'use client';

import { Newspaper } from 'lucide-react';
import { rowLine, rowTitle, useBookSymbols, type BriefingCompany } from '@/components/briefing/BriefingView';
import { HeadlineRow, TextAction } from '@/components/ScreenKit';
import { storyHref, storyId, type Briefing } from '@/lib/briefing';
import type { BriefingBook } from '@/lib/updates/book';
import { LocalTime } from '@/components/LocalTime';
import { personalise } from '@/lib/updates/personalise';

/**
 * The same book order as the full briefing, including Solo's device-only symbols, and the same words on
 * each row: the news in bold, then the ticker, the company and what it does. The source comes last here,
 * because these rows do not open here: each opens its own story in the full briefing.
 */
export function BriefingPreview({ briefing, book, companies = {} }: {
  briefing: Briefing;
  book: BriefingBook;
  /** The companies Lyra follows among the items, by symbol. */
  companies?: Record<string, BriefingCompany>;
}) {
  const holdings = useBookSymbols(book);
  const { holdingsItems, topicItems } = personalise(briefing.items, { holdings, topics: [] });
  const count = briefing.items.length;
  return (
    <>
      {briefing.generatedAt && <p className="text-xs text-ink-3"><LocalTime iso={briefing.generatedAt} /></p>}
      <ul>
        {[...holdingsItems, ...topicItems].slice(0, 2).map((item) => {
          const symbol = item.lyraSymbols[0] ?? item.ticker;
          // The key is its place in the edition: two items can be on one company, under the same headline.
          return (
            <HeadlineRow
              key={briefing.items.indexOf(item)}
              title={rowTitle(item)}
              {...(symbol ? { symbol } : { icon: Newspaper, group: 'research' as const })}
              meta={[rowLine(item, companies), item.sources[0]?.label].filter(Boolean).join(' · ')}
              href={storyHref(storyId(briefing.date, item))}
            />
          );
        })}
      </ul>
      <p className="mt-2 text-xs text-ink-3">{count === 1 ? '1 item, checked against its source.' : `${count} items, each checked against its source.`}</p>
      <TextAction href="/briefing" label="Earlier briefings" />
    </>
  );
}
