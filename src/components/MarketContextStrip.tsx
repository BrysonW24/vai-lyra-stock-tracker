'use client';

import { DataMark } from '@/components/phone/DataLabel';

import { useMemo } from 'react';
import type { MarketContextSnapshot } from '@/lib/market-context';
import { formatNumber } from '@/lib/format';
import { TapeNote } from '@/components/TapeNote';
import { TapePause, useTapePause } from '@/components/TapePause';

export interface MarketContextStripProps {
  data: MarketContextSnapshot;
}

interface TapeEntry {
  key: string;
  label: string;
  value: string;
  change: string;
  changeTone: string;
  href: string;
}

/**
 * Market context as a ticker-tape (same UX as the Intel marquee): the title
 * sits fixed on the left while indices, vol, yields, commodities and sentiment
 * stream behind it. Every item is tappable and opens its primary source. It moves at every
 * width, with a pause button; under reduced motion it is a still, horizontally scrollable row.
 */
export function MarketContextStrip({ data }: MarketContextStripProps) {
  const { paused, toggle } = useTapePause();
  const items = useMemo<TapeEntry[]>(() => {
    const tone = (pct: number | null) => (pct === null ? 'text-ink-2' : pct >= 0 ? 'text-positive' : 'text-negative');
    const pct = (val: number | null) => (val === null ? '-' : `${val >= 0 ? '+' : ''}${val.toFixed(1)}%`);

    const out: TapeEntry[] = [];
    if (data.sp500Price !== null)
      out.push({ key: 'spx', label: 'S&P 500', value: formatNumber(data.sp500Price), change: pct(data.sp500ChangePct), changeTone: tone(data.sp500ChangePct), href: 'https://finance.yahoo.com/quote/%5EGSPC/' });
    if (data.nasdaqPrice !== null)
      out.push({ key: 'ndx', label: 'Nasdaq', value: formatNumber(data.nasdaqPrice), change: pct(data.nasdaqChangePct), changeTone: tone(data.nasdaqChangePct), href: 'https://finance.yahoo.com/quote/%5EIXIC/' });
    if (data.dowPrice !== null)
      out.push({ key: 'dji', label: 'Dow', value: formatNumber(data.dowPrice), change: pct(data.dowChangePct), changeTone: tone(data.dowChangePct), href: 'https://finance.yahoo.com/quote/%5EDJI/' });
    if (data.vixPrice !== null)
      out.push({ key: 'vix', label: 'VIX', value: formatNumber(data.vixPrice, 2), change: pct(data.vixChangePct), changeTone: tone(data.vixChangePct), href: 'https://finance.yahoo.com/quote/%5EVIX/' });
    if (data.yield10y !== null)
      out.push({ key: '10y', label: '10Y yield', value: `${data.yield10y.toFixed(2)}%`, change: pct(data.yield10yChangePct), changeTone: tone(data.yield10yChangePct), href: 'https://finance.yahoo.com/quote/%5ETNX/' });
    if (data.goldPrice !== null)
      out.push({ key: 'gold', label: 'Gold', value: `$${formatNumber(data.goldPrice)}`, change: pct(data.goldChangePct), changeTone: tone(data.goldChangePct), href: 'https://finance.yahoo.com/quote/GC%3DF/' });
    if (data.oilPrice !== null)
      out.push({ key: 'oil', label: 'Oil', value: `$${formatNumber(data.oilPrice, 2)}`, change: pct(data.oilChangePct), changeTone: tone(data.oilChangePct), href: 'https://finance.yahoo.com/quote/CL%3DF/' });
    if (data.btcPrice !== null)
      out.push({ key: 'btc', label: 'BTC', value: `$${formatNumber(data.btcPrice)}`, change: pct(data.btcChangePct), changeTone: tone(data.btcChangePct), href: 'https://finance.yahoo.com/quote/BTC-USD/' });
    if (data.fearGreedIndex !== null)
      out.push({ key: 'fg', label: 'Crypto Fear & Greed', value: String(data.fearGreedIndex), change: data.fearGreedLabel || '-', changeTone: 'text-ink-3', href: 'https://alternative.me/crypto/fear-and-greed-index/' });
    return out;
  }, [data]);

  if (data.source === 'unavailable') {
    return <TapeNote label="Markets" text="Market data unavailable - no figures are shown until the next read succeeds." />;
  }

  if (items.length === 0) return null;

  const quote = (item: TapeEntry, copy = false) => (
    <a
      key={copy ? `copy-${item.key}` : item.key}
      href={item.href}
      aria-hidden={copy || undefined}
      tabIndex={copy ? -1 : undefined}
      target="_blank"
      rel="noopener noreferrer"
      title={`Open source for ${item.label}`}
      className="inline-flex min-h-11 shrink-0 items-center gap-1 whitespace-nowrap pr-4 text-sub tabular-nums transition hover:bg-well"
    >
      <span className="text-ink-2">{item.label}</span>
      <span className="font-semibold text-ink">{item.value}</span>
      <span className={item.changeTone}>{item.change}</span>
    </a>
  );

  return (
    <div data-paused={paused || undefined} className="intel-marquee terminal-panel relative flex min-h-[46px] items-center overflow-hidden rounded-panel">
      <div className="flex shrink-0 flex-col items-start justify-center pl-4 pr-3 leading-tight">
        <span className="text-xs font-semibold uppercase tracking-[0.08em] text-blue-info">Markets</span>
        {data.source === 'sample' && <DataMark kind="sample" />}
      </div>

      {/* All quotes remain reachable by scrolling, or with Tab, in one static rail. */}
      <ul className={`no-scrollbar min-w-0 flex-1 items-center overflow-x-auto motion-reduce:flex ${paused ? 'flex' : 'hidden'}`} aria-label="Markets figures">
        {items.map((item) => (
          <li key={item.key} className="flex shrink-0">{quote(item)}</li>
        ))}
      </ul>

      <div className={`relative min-w-0 flex-1 overflow-hidden motion-reduce:hidden ${paused ? 'hidden' : ''}`}>
        <div className="context-track flex w-max items-center">
          {items.map((item) => quote(item))}
          {items.map((item) => quote(item, true))}
        </div>
        {/* Both edges fade, so a figure slides under the Markets label instead of being cut through (Lyra-walk, 17 Dec). */}
        <div className="pointer-events-none absolute inset-y-0 left-0 w-6 bg-gradient-to-r from-panel to-transparent" />
        <div className="pointer-events-none absolute inset-y-0 right-0 w-8 bg-gradient-to-l from-panel to-transparent" />
      </div>
      <TapePause name="Markets" paused={paused} onToggle={toggle} />
    </div>
  );
}
