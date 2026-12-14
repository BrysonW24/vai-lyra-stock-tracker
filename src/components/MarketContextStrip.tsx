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
 * Market context as a ticker-tape (same UX as the Intel marquee): the regime badge
 * sits fixed on the left while indices, vol, yields, commodities and sentiment
 * stream behind it. Every item is tappable and opens its primary source. It moves at every
 * width, with a pause button; under reduced motion it is a still list instead.
 */
export function MarketContextStrip({ data }: MarketContextStripProps) {
  const { paused, toggle } = useTapePause();
  const regime = useMemo(() => {
    switch (data.regime) {
      case 'risk_on':
        return { text: 'text-positive', dot: 'bg-positive' };
      case 'risk_off':
        return { text: 'text-negative', dot: 'bg-negative' };
      case 'neutral':
      default:
        return { text: 'text-blue-focus', dot: 'bg-blue-focus' };
    }
  }, [data.regime]);

  const items = useMemo<TapeEntry[]>(() => {
    const tone = (pct: number | null) => (pct === null ? 'text-ink-2' : pct >= 0 ? 'text-positive' : 'text-negative');
    const pct = (val: number | null) => (val === null ? '-' : `${val >= 0 ? '+' : ''}${val.toFixed(2)}%`);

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

  return (
    <div data-paused={paused || undefined} className="intel-marquee terminal-panel glass-hero relative flex items-center overflow-hidden rounded-panel">
      {/* Fixed feed title - same treatment as the Intel tape. Dot stays regime-coloured. */}
      <div className="z-20 flex shrink-0 items-center gap-1.5 border-r border-line bg-chrome px-2.5 py-1 sm:px-3">
        <span className={`h-1.5 w-1.5 animate-pulse rounded-full ${regime.dot}`} />
        {/* Regime as a WORD, not just an unlabeled dot - and honest sourcing: frozen
            demo numbers must never present as live (same convention as LiveWire). On a phone the
            word sits under the title, so the label leaves most of the width to the tape. */}
        <span className="flex flex-col leading-tight sm:flex-row sm:items-center sm:gap-1.5">
          <span className="font-mono text-xs font-semibold uppercase tracking-[0.12em] text-pending">Markets</span>
          <span className={`font-mono text-xs uppercase tracking-[0.08em] ${regime.text}`}>
            {data.regime.replace('_', ' ')}
          </span>
          {data.source === 'sample' && (
            <span className="self-start sm:self-auto">
              <DataMark kind="sample" />
            </span>
          )}
        </span>
      </div>

      {/* Audit V5B-028: every figure can be read. Under reduced motion the figures stand still, each
          once; otherwise the tape moves and the pause button holds it. */}
      <ul className="hidden min-w-0 flex-1 flex-wrap items-center motion-reduce:flex" aria-label="Markets figures">
        {items.map((item) => (
          <li key={item.key} className="border-r border-line">
            <a
              href={item.href}
              target="_blank"
              rel="noopener noreferrer"
              title={`Open source for ${item.label}`}
              className="inline-flex min-h-11 items-center gap-1.5 px-3 font-mono transition hover:bg-line/30"
            >
              <span className="text-xs uppercase tracking-[0.12em] text-ink-3">{item.label}</span>
              <span className="text-xs font-semibold text-ink-title">{item.value}</span>
              <span className={`text-xs ${item.changeTone}`}>{item.change}</span>
            </a>
          </li>
        ))}
      </ul>

      {/* Scrolling track (items duplicated for a seamless loop) */}
      <div className="relative min-w-0 flex-1 overflow-hidden motion-reduce:hidden">
        <div className="context-track flex w-max items-center">
          {[...items, ...items].map((item, i) => (
            <a
              key={`${item.key}-${i}`}
              href={item.href}
              aria-hidden={i >= items.length || undefined}
              tabIndex={i >= items.length ? -1 : undefined}
              target="_blank"
              rel="noopener noreferrer"
              title={`Open source for ${item.label}`}
              className="inline-flex min-h-11 shrink-0 items-center gap-1.5 border-r border-line px-4 font-mono transition hover:bg-line/30"
            >
              <span className="text-xs uppercase tracking-[0.14em] text-ink-3">{item.label}</span>
              <span className="text-xs font-semibold text-ink-title">{item.value}</span>
              <span className={`text-xs ${item.changeTone}`}>{item.change}</span>
            </a>
          ))}
        </div>
        {/* Right edge fade */}
        <div className="pointer-events-none absolute inset-y-0 right-0 z-10 w-10 bg-gradient-to-l from-chrome to-transparent" />
      </div>
      <TapePause name="Markets" paused={paused} onToggle={toggle} />
    </div>
  );
}
