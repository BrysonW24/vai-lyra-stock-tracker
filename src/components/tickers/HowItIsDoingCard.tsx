'use client';

import { useState } from 'react';
import { HeadlineFigure } from '@/components/ScreenKit';
import { AgainstIndexChart, ChartKeys } from '@/components/ScreenKitCharts';
import { SpanSwitch } from '@/components/ScreenKitForms';
import { writtenDay } from '@/lib/local-day';
import type { DoingView, Span } from './how-it-is-doing';

/**
 * The "How it is doing" card (mockups/ticker-v3.html, frame 1e): the change over the chosen span, the index
 * beside it, the switch, the two lines and their names. Every figure arrives worked out; this holds only which
 * span is showing. It opens on the longest span the stock's closes cover.
 */
export function HowItIsDoingCard({ symbol, indexName, views }: { symbol: string; indexName: string; views: DoingView[] }) {
  const [span, setSpan] = useState<Span>(views[views.length - 1]!.span);
  const view = views.find((candidate) => candidate.span === span) ?? views[views.length - 1]!;
  return (
    <section aria-label="How it is doing" data-testid="ticker-doing" className="terminal-panel grid gap-[8px] rounded-panel p-[16px]">
      <h2 className="text-body font-[650] text-ink">How it is doing</h2>
      <HeadlineFigure label={view.label} value={view.figure} note={view.against ?? undefined} />
      {views.length > 1 ? (
        <SpanSwitch label="How far back" value={view.span} onChange={setSpan} options={views.map((option) => ({ value: option.span, label: option.span }))} />
      ) : null}
      <AgainstIndexChart own={view.own} index={view.index} days={view.days} label={view.heard} />
      <ChartKeys label="Lines in the chart" keys={[{ name: symbol, slot: 'own' as const }, ...(view.index ? [{ name: indexName, slot: 'index' as const }] : [])]} />
      <p className="text-xs text-ink-3">Yahoo Finance daily closes, to {writtenDay(view.through)}</p>
    </section>
  );
}
