import { AsOfMark } from '@/components/tickers/AsOfMark';
import Link from 'next/link';
import { TickerLogo } from '@/components/TickerLogo';
import type { WatchlistRow } from '@/types/scanner';
import { formatCurrency, formatSignedNumber, formatVolumeRatio } from '@/lib/format';
import { tradeCurrency } from '@/lib/symbols';

/**
 * Watchlist trigger board - the meaningful version. A watchlist name only "triggers"
 * when TWO gates line up: price comes into your buy zone, and the signal score
 * confirms. This board makes that legible - a plain-English read of where each name
 * stands, a progress bar for each gate, and the momentum behind it. Research only.
 */

const STATE_CHIP: Record<WatchlistRow['triggerState'], string> = {
  triggered: 'border-positive/40 bg-positive-tint text-positive',
  approaching: 'border-accent-border bg-accent-tint text-accent',
  not_ready: 'border-line-strong bg-panel text-ink-2',
  missed: 'border-line-hair bg-panel text-ink-3',
  invalidated: 'border-negative/50 bg-negative/10 text-negative',
};

/** A level in its listing's currency: BHP.AX in A$, a US name in $, any other a plain number. */
function levelMoney(value: number, symbol: string): string {
  const currency = tradeCurrency(symbol);
  return formatCurrency(value, currency === 'unknown' ? '' : currency);
}

function read(item: WatchlistRow): string {
  // A level that cannot be read across a share split makes no claim about price.
  if (item.levelUnchecked) return item.levelNote ?? 'Your level is not being checked.';
  const sentence = reading(item);
  return item.levelNote ? `${sentence} ${item.levelNote}` : sentence;
}

function reading(item: WatchlistRow): string {
  const dist = Math.abs(item.distanceToTarget);
  const scoreGap = item.targetSignalScore - item.signalScore;
  const momentum = item.scoreDelta > 0 ? 'building' : item.scoreDelta < 0 ? 'fading' : 'flat';
  const momentumTail = item.scoreDelta === 0 ? '' : ` and ${momentum}`;
  // No explicit price target => this rule watches on signal score alone. Never describe the
  // current price as "your buy zone" (the 2026-07-27 audit V4 fix); phrase around the score.
  if (item.targetBuyZone === null) {
    switch (item.triggerState) {
      case 'triggered':
        return `Strong setup - the signal has confirmed at ${item.signalScore} (your ${item.targetSignalScore} target). Your move.`;
      case 'approaching':
        return `Warming up - signal at ${item.signalScore}${momentumTail}, ${scoreGap > 0 ? `${scoreGap} short of your ${item.targetSignalScore} target` : `holding your ${item.targetSignalScore} target`}.`;
      case 'invalidated':
        return `Thesis weakening - the signal rolled over (${item.signalScore}, ${formatSignedNumber(item.scoreDelta, 0)}) below your ${item.targetSignalScore} target.`;
      case 'not_ready':
      default:
        return `On the bench - watching on signal only; still soft at ${item.signalScore} of a ${item.targetSignalScore} target. Add a buy price to also gate on price.`;
    }
  }
  const zone = levelMoney(item.targetBuyZone, item.symbol);
  switch (item.triggerState) {
    case 'triggered':
      return `Both gates met - price is in your ${zone} buy zone and the signal has confirmed at ${item.signalScore}. Your move.`;
    case 'approaching':
      return `Closing in - ${dist.toFixed(1)}% from your ${zone} buy zone, signal ${momentum} at ${item.signalScore}${scoreGap > 0 ? `, ${scoreGap} short of your ${item.targetSignalScore} target` : ''}.`;
    case 'missed':
      return `Ran without you - cleared your ${zone} zone before the signal confirmed. Wait for a pullback or re-set the target.`;
    case 'invalidated':
      return `Thesis weakening - the signal rolled over (${item.signalScore}, ${formatSignedNumber(item.scoreDelta, 0)}) below your ${item.targetSignalScore} target.`;
    case 'not_ready':
    default:
      return `On the bench - ${dist.toFixed(1)}% from your ${zone} buy zone and the signal is still soft at ${item.signalScore} of a ${item.targetSignalScore} target.`;
  }
}

function Gate({ label, current, target, pct, tone }: { label: string; current: string; target: string; pct: number; tone: string }) {
  return (
    <div>
      <div className="flex items-baseline justify-between font-mono text-[10px]">
        <span className="text-ink-3">{label}</span>
        <span className="text-ink-2">
          {current} <span className="text-ink-dim">/ {target}</span>
        </span>
      </div>
      <div className="mt-1 h-1 overflow-hidden rounded-full bg-line">
        <div className={`h-full rounded-full ${tone}`} style={{ width: `${Math.max(4, Math.min(100, pct))}%` }} />
      </div>
    </div>
  );
}

export function WatchlistTriggerBoard({ rows }: { rows: WatchlistRow[] }) {
  return (
    <div className="terminal-panel overflow-hidden rounded-panel">
      <div className="border-b border-line px-3 py-2">
        <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-ink-3">Watchlist - about to set up</p>
        <p className="mt-0.5 text-[10px] leading-snug text-ink-2">
          A name triggers when both gates align: price drops into your buy zone, and the signal score confirms.
        </p>
      </div>
      <div className="divide-y divide-line">
        {rows.length === 0 ? (
          <p className="px-3 py-4 text-center text-[11px] text-ink-3">No watchlist names yet. Add targets to track setups here.</p>
        ) : (
          rows.map((item) => {
            // Unscanned rows (no overlay, no fetched signal) have no price and no engine
            // read - gates render empty and the metrics line says so instead of dressing
            // structural zeros as measurements (2026-08-14 audit).
            const scanned = item.scanned !== false;
            const dist = Math.abs(item.distanceToTarget);
            const priceProgress = scanned && !item.levelUnchecked ? 100 - dist * 12 : 0; // at the zone = full; ~8% away = near empty
            const signalProgress = scanned ? (item.signalScore / Math.max(1, item.targetSignalScore)) * 100 : 0;
            const signalConfirmed = scanned && item.signalScore >= item.targetSignalScore;
            return (
              <div className="px-3 py-2.5" key={item.symbol}>
                <div className="flex items-center gap-2">
                  <TickerLogo symbol={item.symbol} companyName={item.companyName} size={14} />
                  <Link prefetch={false} href={`/tickers/${item.symbol}`} className="inline-flex min-h-[44px] items-center font-mono text-[12px] font-semibold text-ink sm:min-h-0">
                    {item.symbol}
                  </Link>
                  <span className="truncate text-[11px] text-ink-3">{item.companyName}</span>
                  <span className={`ml-auto shrink-0 rounded border px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-[0.1em] ${STATE_CHIP[item.triggerState]}`}>
                    {item.alertStatus}
                  </span>
                </div>
                <p className="mt-1 text-[11px] leading-snug text-ink-title">{read(item)}</p>
                <div className="mt-2 grid grid-cols-2 gap-3">
                  <Gate
                    label="Price into zone"
                    current={formatCurrency(item.currentPrice)}
                    target={item.levelUnchecked ? 'not checked' : item.targetBuyZone === null ? 'any' : levelMoney(item.targetBuyZone, item.symbol)}
                    pct={item.targetBuyZone === null ? 100 : priceProgress}
                    tone="bg-blue-info"
                  />
                  <Gate
                    label="Signal confirm"
                    current={scanned ? item.signalScore.toString() : '-'}
                    target={item.targetSignalScore.toString()}
                    pct={signalProgress}
                    tone={signalConfirmed ? 'bg-positive' : 'bg-accent'}
                  />
                </div>
                {scanned ? (
                  <p className="mt-1.5 font-mono text-[10px] text-ink-3">
                    RSI {Math.round(item.rsi)} · MACD hist {item.macdHistogram.toFixed(2)} · Vol {formatVolumeRatio(item.volumeRatio)} · score{' '}
                    {formatSignedNumber(item.scoreDelta, 0)} since scan <AsOfMark open={item.scoreOpen} scoredThrough={item.scoredThrough} />
                  </p>
                ) : (
                  <p className="mt-1.5 font-mono text-[10px] text-ink-dim">
                    Not scanned - this symbol is outside the scanned universe and has no live reads yet.
                  </p>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
