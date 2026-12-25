'use client';

import { useState } from 'react';
import { HeadlineFigure } from '@/components/ScreenKit';
import { AgainstIndexChart, ChartKeys, type ChartPin } from '@/components/ScreenKitCharts';
import { Sentences } from '@/components/Sentences';
import { Segmented, SpanSwitch } from '@/components/ScreenKitForms';
import { writtenDay } from '@/lib/local-day';
import { CandleDetails, CandlesBody, CandlesUnread } from './CandleCards';
import type { Candles } from './candles';
import { useChartLook, type ChartLook } from './chart-choice';
import type { DoingView, Span } from './how-it-is-doing';

const LOOKS: Array<{ value: ChartLook; label: string }> = [{ value: 'line', label: 'Line' }, { value: 'candles', label: 'Candles' }];

/**
 * The "How it is doing" card (mockups/ticker-v3.html, frame 1e): the change over the chosen span, the index
 * beside it, the switch, the two lines and their names. Every figure arrives worked out; this holds only which
 * span is showing and which dot is open. It opens on the longest span the stock's closes cover. `pins` are each
 * span's numbered dots, in the order of `views`: touch one for what happened that day.
 *
 * With `candles` a switch at the top changes the line for bars (mockups/chart-candles-v3.html). The line is what a new
 * reader sees, the choice is remembered on the device, and the span carries over. Where only closes are known the line
 * stays and the card says why. A stock listed under a month ago has no line yet, so its few bars show with no switch.
 */
export function HowItIsDoingCard({ symbol, indexName, views, pins = [], candles }: { symbol: string; indexName: string; views: DoingView[]; pins?: ChartPin[][]; candles?: Candles }) {
  const [look, setLook] = useChartLook();
  const [span, setSpan] = useState<Span>(views[views.length - 1]?.span ?? '1M');
  // The dot's own number, not its place: a shorter span shows fewer dots, and an open one that is still there stays open.
  const [openDot, setOpenDot] = useState<number | null>(null);
  const [bar, setBar] = useState<number | null>(null);
  const [reading, setReading] = useState(false);
  const pickSpan = (next: Span) => {
    setSpan(next);
    setBar(null);
  };
  const wanted = views.length === 0 ? 'candles' : look;
  const bars = candles?.status === 'read' && candles.views.length > 0 ? candles : null;
  const barsView = bars ? bars.views.find((candidate) => candidate.span === span) ?? bars.views[bars.views.length - 1]! : null;
  const onlyCloses = candles?.status === 'read' && !bars;
  const showing: ChartLook = candles && wanted === 'candles' && !onlyCloses ? 'candles' : 'line';
  return (
    <>
      <section aria-label="How it is doing" data-testid="ticker-doing" className="terminal-panel grid gap-[8px] rounded-panel p-[16px]">
        <h2 className="text-body font-[650] text-ink">How it is doing</h2>
        {candles && views.length > 0 ? <Segmented label="Line or candles" value={showing} onChange={setLook} options={LOOKS} /> : null}
        {showing === 'line' ? (
          <LineBody symbol={symbol} indexName={indexName} views={views} pins={pins} span={span} onSpan={pickSpan} openDot={openDot} onDot={setOpenDot} />
        ) : bars && barsView ? (
          <CandlesBody symbol={symbol} candles={bars} view={barsView} onSpan={pickSpan} chosen={bar} onChoose={setBar} reading={reading} onReading={() => setReading(!reading)} />
        ) : (
          <CandlesUnread symbol={symbol} />
        )}
        {onlyCloses && wanted === 'candles' ? (
          <p role="status" className="text-small text-ink-2">
            <Sentences plain headline="Candles need each day's open, high and low." lines={['Lyra has only the close for this one.']} />
          </p>
        ) : null}
      </section>
      {showing === 'candles' && bars && barsView ? <CandleDetails candles={bars} view={barsView} chosen={bar} reading={reading} onLine={views.length > 0 ? () => setLook('line') : undefined} /> : null}
    </>
  );
}

/** The two lines, as the card has always drawn them. */
function LineBody({ symbol, indexName, views, pins, span, onSpan, openDot, onDot }: { symbol: string; indexName: string; views: DoingView[]; pins: ChartPin[][]; span: Span; onSpan: (span: Span) => void; openDot: number | null; onDot: (number: number | null) => void }) {
  const view = views.find((candidate) => candidate.span === span) ?? views[views.length - 1];
  if (!view) return null;
  const shown = pins[views.indexOf(view)] ?? [];
  const open = shown.findIndex((pin) => pin.number === openDot);
  const first = shown[0]?.number;
  return (
    <>
      <HeadlineFigure label={view.label} value={view.figure} note={view.against ?? undefined} />
      {views.length > 1 ? (
        <SpanSwitch label="How far back" value={view.span} onChange={onSpan} options={views.map((option) => ({ value: option.span, label: option.span }))} />
      ) : null}
      <AgainstIndexChart own={view.own} index={view.index} days={view.days} label={view.heard} pins={shown} openPin={open < 0 ? null : open} onPin={(place) => onDot(place === null ? null : shown[place]?.number ?? null)} />
      <ChartKeys label="Lines in the chart" keys={[{ name: symbol, slot: 'own' as const }, ...(view.index ? [{ name: indexName, slot: 'index' as const }] : []), ...(first === undefined ? [] : [{ name: 'Its row under What is new', slot: 'number' as const, number: first }])]} />
      <p className="text-xs text-ink-3">Yahoo Finance daily closes, to {writtenDay(view.through)}</p>
    </>
  );
}
