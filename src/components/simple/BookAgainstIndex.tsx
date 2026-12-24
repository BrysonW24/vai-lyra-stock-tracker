'use client';

import { useState } from 'react';
import { AgainstIndexChart, ChartKeys, ChartOutline, type ChartKey } from '@/components/ScreenKitCharts';
import { Segmented } from '@/components/ScreenKitForms';
import { Sentences } from '@/components/Sentences';
import { youCard } from '@/lib/portfolio-first-card';
import { rangeFor, type LineSpan } from '@/lib/portfolio-lines';
import { useIndexReads } from '@/lib/use-index-reads';
import type { PortfolioHolding } from '@/types/scanner';

const SPANS: Array<{ value: LineSpan; label: string }> = [
  { value: '1W', label: '1W' },
  { value: '1M', label: '1M' },
  { value: '1Y', label: '1Y' },
  { value: 'Bought', label: 'Since bought' },
];

/**
 * The picture on Home's first card (home-v3.html): your portfolio's line in ink against the S&P 500 dashed, the
 * space between them green where you are ahead and red where you are behind, over a week, a month (to start), a
 * year or since you bought. Every figure and sentence is `youCard`'s, the one Portfolio's own card uses, so the
 * two screens cannot disagree.
 *
 * Draw it only for a book `canDrawYou` allows.
 */
export function BookAgainstIndex({ holdings, account }: { holdings: PortfolioHolding[]; account: boolean }) {
  const [span, setSpan] = useState<LineSpan>('1M');
  const { loading, market, actions, closes } = useIndexReads(holdings, rangeFor(span), account);
  const card = !loading && market ? youCard(holdings, market, closes, actions, span) : null;
  const keys: ChartKey[] = card?.chart ? [...(card.ownKey ? [{ ...card.ownKey, slot: 'own' as const }] : []), ...(card.indexKey ? [{ ...card.indexKey, slot: 'index' as const }] : [])] : [];
  const words = card ? [...card.head.notes, ...card.facts] : loading ? [] : ['The S&P 500 could not be read just now, so no chart is drawn.'];
  return (
    <div className="grid gap-[8px]" aria-busy={loading || undefined}>
      <Segmented label="Period" value={span} onChange={setSpan} options={SPANS} />
      {loading ? (
        <>
          <ChartOutline />
          <span className="sr-only">Reading the daily prices</span>
        </>
      ) : null}
      {card?.chart ? <AgainstIndexChart own={card.chart.own} index={card.chart.index} days={card.chart.days} label={card.chart.label} /> : null}
      <ChartKeys label="Lines in the chart" keys={keys} />
      {words.length > 0 ? (
        <p className="text-xs text-ink-3">
          <Sentences plain headline={words[0]!} lines={words.slice(1)} />
        </p>
      ) : null}
    </div>
  );
}
