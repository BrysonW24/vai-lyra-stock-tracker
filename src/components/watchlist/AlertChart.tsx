'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { GroupLabel } from '@/components/ScreenKit';
import { ChartOutline } from '@/components/ScreenKitCharts';
import { PriceChart } from '@/components/ScreenKitPrice';
import { markWords, priceMarks } from '@/components/tickers/candles';
import { alertLines } from '@/lib/alert-chart';
import { formatSharePrice } from '@/lib/format';
import { pointsWithin } from '@/lib/price-range';
import { requestHoldingCloses } from '@/lib/request-holding-closes';
import { tradeCurrency } from '@/lib/symbols';

/** The drawing's span: 24 Nov to 23 Dec. */
const DAYS = 30;
/** The least a shaded part takes, as a share of the prices drawn. */
const SHADED_ROOM = 0.05;

/** One card round the chart and the sizes under it. */
const CARD = 'terminal-panel rounded-panel space-y-3 p-[16px]';

const dayWords = (date: string) =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', timeZone: 'UTC' });

type Read = { points: { date: string; value: number }[]; finished: boolean } | 'reading' | 'failed';

/**
 * The alerts sheet's chart (v3 review, around the core, 5): 30 days of closes, only the lines that send an alert,
 * the prices where the next one fires shaded, and the names in the margin. It takes only alerts that are really
 * sent, and with none of those it draws no chart: a shaded part is a promise. The read sends the ticker alone, in
 * the body of the request. `children` are the move sizes: in the chart's own card under it, as drawn, with no border
 * of their own, and on the sheet as they are when there is no chart.
 */
export function AlertChart({ symbol, startName, startPrice, steps, level, children }: {
  symbol: string;
  /** "Added" or "Bought". */
  startName: string;
  startPrice?: number;
  /** Move sizes that send an alert for this name. Empty when none does. */
  steps: readonly number[];
  /** The reader's level, when crossing it sends an alert. */
  level?: number | null;
  children?: ReactNode;
}) {
  const [read, setRead] = useState<Read>('reading');
  const sends = steps.length > 0 || level != null;
  const unknownStart = steps.length > 0 && !(startPrice !== undefined && startPrice > 0);
  const draws = level != null || (steps.length > 0 && !unknownStart);
  useEffect(() => {
    if (!draws) return;
    let here = true;
    void requestHoldingCloses(symbol, '1y').then((closes) => {
      if (!here) return;
      const series = closes?.[symbol];
      const points = pointsWithin((series?.dates ?? [])
        .map((date, place) => ({ date, value: series!.closes[place]! }))
        .filter(({ value }) => Number.isFinite(value)), DAYS);
      setRead(points.length < 2 ? 'failed' : { points, finished: series!.lastDayFinished !== false });
    });
    return () => { here = false; };
  }, [symbol, draws]);

  if (!sends) return <>{children}</>;
  const noStart = unknownStart && (
    <p className="text-sm text-ink-2">{startName === 'Bought' ? 'What you paid is not known, so its moves are not drawn.' : 'No price was saved when you added it, so its moves are not drawn.'}</p>
  );
  if (!draws) return <>{noStart}{children}</>;
  if (read === 'reading') {
    return (
      <div className={CARD}>
        <div aria-busy="true" className="min-h-[260px]">
          <p role="status" className="sr-only">Loading prices for {symbol}.</p>
          <ChartOutline tall={176} />
        </div>
        {children}
      </div>
    );
  }
  if (read === 'failed') return <><p className="text-sm text-ink-2">Prices could not be read just now, so no chart is drawn.</p>{children}</>;

  const money = (price: number) => formatSharePrice(price, tradeCurrency(symbol));
  const closes = read.points.map(({ value }) => value);
  const { levels, alerts, off, low, high } = alertLines({ closes, startName, startPrice, steps, level: level ?? null, money });
  // An alert on the outermost gridline would have no height to shade, so the scale leaves room past it.
  const room = (high - low) * SHADED_ROOM;
  const has = (side: 'above' | 'below') => alerts.some((alert) => alert.side === side);
  const marks = priceMarks(low - (has('below') ? room : 0), high + (has('above') ? room : 0));
  const first = dayWords(read.points[0]!.date);
  const last = dayWords(read.points.at(-1)!.date);
  const fires = alerts.map(({ side, price }) => `from ${money(price)} ${side === 'above' ? 'up' : 'down'}`).join(' and ');
  return (
    <div data-alert-chart className="space-y-2">
      <div data-alert-card className={CARD}>
        <div>
          <GroupLabel>{alerts.length > 0 ? 'You hear when the line enters a shaded part' : 'The last 30 days'}</GroupLabel>
          <div className="mt-[12px]">
            <PriceChart
              points={closes}
              marks={marks}
              markWords={(mark) => markWords(mark, marks)}
              levels={levels}
              alerts={alerts}
              days={[first, last]}
              label={`${symbol} daily closes, ${first} to ${last}, from ${money(closes[0]!)} to ${money(closes.at(-1)!)}${fires ? `. Shaded: ${fires}` : ''}`}
            />
          </div>
          {off.map(({ name, price }) => (
            <p key={name} className="text-sm text-ink-2">Too far away to draw: {name.endsWith('%') ? `${name}, at ${money(price)}` : `your ${money(price)} level`}.</p>
          ))}
          {noStart}
        </div>
        {children}
      </div>
      <p className="text-xs text-ink-3">{read.finished ? `Yahoo Finance daily closes, to ${last}` : `Yahoo Finance daily closes, and the price so far on ${last}`}</p>
    </div>
  );
}
