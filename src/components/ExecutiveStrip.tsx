'use client';

import { useState } from 'react';
import { TickerLogo } from '@/components/TickerLogo';
import { SignalDrawer } from '@/components/SignalDrawer';
import { RotatingFaces } from '@/components/RotatingFaces';
import { formatCurrency, formatSignedPercent, toneClass } from '@/lib/format';
import { priceAsOf } from '@/lib/price-as-of';
import { dayInWords } from '@/lib/local-day';
import type { SignalRow } from '@/types/scanner';

/**
 * The price a narrow tile can hold, at the 12px floor. At 320px a tile has about 56px of room; "$457.12" is about
 * 48px, "$1,234.56" about 62px and would overflow. Below 400px a price from 1,000 up drops its cents ("$1,235",
 * about 41px) and from 100,000 up reads in thousands ("$700K", about 36px; "$12,345" is about 50px and fits as is).
 * From 400px the full figure shows.
 */
export function shortPrice(value: number): string {
  if (!Number.isFinite(value) || value < 1000) return formatCurrency(value);
  if (value >= 100_000) return `$${Math.round(value / 1000).toLocaleString('en-US')}K`;
  return value.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
}

export function PriceFigure({ value }: { value: number }) {
  const full = formatCurrency(value);
  const short = shortPrice(value);
  if (short === full) return <span className="whitespace-nowrap font-mono text-[11px] tracking-tight text-ink-title">{full}</span>;
  return (
    <span className="whitespace-nowrap font-mono text-[11px] tracking-tight text-ink-title">
      <span className="min-[400px]:hidden">{short}</span>
      <span className="hidden min-[400px]:inline">{full}</span>
    </span>
  );
}

/**
 * What a panel's figures are as of (row 596): the newest bar time among its tiles, read in that name's
 * exchange zone ("as of close, Wed 9 Dec"). Null when no tile has a readable time - the line is dropped
 * rather than claiming a scan Solo never ran.
 */
export function stripAsOf(signals: SignalRow[], now: Date = new Date()): string | null {
  let newest: SignalRow | null = null;
  for (const signal of signals) {
    const at = Date.parse(signal.lastUpdated ?? '');
    if (Number.isFinite(at) && (newest === null || at > Date.parse(newest.lastUpdated))) newest = signal;
  }
  if (newest?.priceDay) {
    const read = priceAsOf(`${newest.priceDay}T12:00:00Z`, newest.symbol, now);
    const session = newest.priceFinal === false ? 'open session' : 'close';
    return `As of ${session}, ${dayInWords(newest.priceDay)}${read?.stale ? ' - stale' : ''}`;
  }
  const read = newest ? priceAsOf(newest.lastUpdated, newest.symbol, now) : null;
  return read ? `As of ${read.label}${read.stale ? ' - stale' : ''}` : null;
}

export interface StripPanel {
  /** Header label, e.g. "Your book", "Watchlist leaders". */
  label: string;
  signals: SignalRow[];
}

/**
 * Executive strip - a rotating feature space across the top of Command. It rolls
 * through panels (Your book -> Watchlist leaders -> Watchlist losers -> Watchlist
 * picks) with the same slot-machine animation as the metric tiles, so one strip
 * carries four reads. Tap any tile for the full signal explainer drawer.
 */
export function ExecutiveStrip({ panels }: { panels: StripPanel[] }) {
  const [selected, setSelected] = useState<SignalRow | null>(null);
  const usable = panels.filter((p) => p.signals.length > 0);
  if (usable.length === 0) return null;

  const faces = usable.map((panel) => (
    <div key={panel.label}>
      <div className="flex items-center justify-between gap-2 px-3 pb-1.5 pt-2">
        <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-ink-3">{panel.label} · tap a tile</p>
        {stripAsOf(panel.signals) && (
          <span data-testid="strip-as-of" className="inline-flex items-center gap-1 font-mono text-[9px] font-semibold uppercase tracking-[0.12em] text-ink-3">
            {stripAsOf(panel.signals)}
          </span>
        )}
      </div>
      <div className="grid grid-cols-4 gap-1 px-3 pb-2.5 min-[400px]:gap-1.5">
        {panel.signals.slice(0, 4).map((s) => (
          <button
            key={s.symbol}
            type="button"
            onClick={() => setSelected(s)}
            className="flex min-w-0 flex-col gap-0.5 rounded-cell border border-line bg-panel px-1 py-1.5 text-left min-[400px]:px-2 transition hover:border-line-hair"
          >
            <div className="flex items-center gap-1">
              <TickerLogo symbol={s.symbol} companyName={s.companyName} size={13} />
              <span className="truncate font-mono text-[11px] font-semibold text-ink">{s.symbol}</span>
            </div>
            <PriceFigure value={s.close} />
            <span className={`font-mono text-[10px] ${toneClass(s.priceChange1d)}`}>{formatSignedPercent(s.priceChange1d)}</span>
          </button>
        ))}
      </div>
    </div>
  ));

  return (
    <section className="terminal-panel overflow-hidden rounded-panel">
      <RotatingFaces faces={faces} intervalMs={7500} />
      <SignalDrawer signal={selected} onClose={() => setSelected(null)} />
    </section>
  );
}
