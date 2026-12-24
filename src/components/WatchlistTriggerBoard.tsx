import { AsOfMark } from '@/components/tickers/AsOfMark';
import Link from 'next/link';
import { TickerLogo } from '@/components/TickerLogo';
import type { WatchlistRow } from '@/types/scanner';
import { formatListingPrice, formatVolumeRatio } from '@/lib/format';
import { changeText, FIRST_SCAN, isKnown, SCORE_UNTESTED } from '@/lib/score-words';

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

function read(item: WatchlistRow): string {
  // A level that cannot be read across a share split makes no claim about price.
  if (item.levelUnchecked) return item.levelNote ?? 'Your level is not being checked.';
  const sentence = reading(item);
  return item.levelNote ? `${sentence} ${item.levelNote}` : sentence;
}

function reading(item: WatchlistRow): string {
  // No score yet: the signal gate has nothing to check, and no figure is said as 0.
  if (!isKnown(item.signalScore)) return 'No score yet, so the signal gate cannot be checked.';
  const dist = Math.abs(item.distanceToTarget);
  const scoreGap = item.targetSignalScore - item.signalScore;
  // A first scan has no move yet, so it is never "flat".
  const momentum = !isKnown(item.scoreDelta) ? `on its ${FIRST_SCAN}` : item.scoreDelta > 0 ? 'building' : item.scoreDelta < 0 ? 'fading' : 'flat';
  const momentumTail = !isKnown(item.scoreDelta) || item.scoreDelta === 0 ? '' : ` and ${momentum}`;
  // No explicit price target => this rule watches on signal score alone. Never describe the
  // current price as "your buy zone" (the 2026-07-27 audit V4 fix); phrase around the score.
  if (item.targetBuyZone === null) {
    switch (item.triggerState) {
      case 'triggered':
        return `Score target reached - the score is ${item.signalScore} (your ${item.targetSignalScore} target). ${SCORE_UNTESTED}`;
      case 'approaching':
        return `Warming up - signal at ${item.signalScore}${momentumTail}, ${scoreGap > 0 ? `${scoreGap} short of your ${item.targetSignalScore} target` : `holding your ${item.targetSignalScore} target`}.`;
      case 'invalidated':
        return `Thesis weakening - the signal rolled over (${item.signalScore}, ${changeText(item.scoreDelta, item.signalScore)}) below your ${item.targetSignalScore} target.`;
      case 'not_ready':
      default:
        return `On the bench - watching on signal only; still soft at ${item.signalScore} of a ${item.targetSignalScore} target. Add a buy price to also gate on price.`;
    }
  }
  const zone = formatListingPrice(item.targetBuyZone, item.symbol);
  switch (item.triggerState) {
    case 'triggered':
      return `Both levels reached - price is in your ${zone} buy zone and the score is ${item.signalScore}, at your ${item.targetSignalScore} target. ${SCORE_UNTESTED}`;
    case 'approaching':
      return `Closing in - ${dist.toFixed(1)}% from your ${zone} buy zone, signal ${momentum} at ${item.signalScore}${scoreGap > 0 ? `, ${scoreGap} short of your ${item.targetSignalScore} target` : ''}.`;
    case 'missed':
      return `Ran without you - cleared your ${zone} zone before the score reached your target. Wait for a pullback or re-set the target.`;
    case 'invalidated':
      return `Thesis weakening - the signal rolled over (${item.signalScore}, ${changeText(item.scoreDelta, item.signalScore)}) below your ${item.targetSignalScore} target.`;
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
          A name triggers when both levels are reached: price drops into your buy zone, and the score reaches your target.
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
            const scored = scanned && isKnown(item.signalScore);
            const signalProgress = scored ? ((item.signalScore ?? 0) / Math.max(1, item.targetSignalScore)) * 100 : 0;
            const signalConfirmed = scored && (item.signalScore ?? 0) >= item.targetSignalScore;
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
                    current={formatListingPrice(item.currentPrice, item.symbol)}
                    target={item.levelUnchecked ? 'not checked' : item.targetBuyZone === null ? 'any' : formatListingPrice(item.targetBuyZone, item.symbol)}
                    pct={item.targetBuyZone === null ? 100 : priceProgress}
                    tone="bg-blue-info"
                  />
                  <Gate
                    label="Signal confirm"
                    current={scored ? String(item.signalScore) : '-'}
                    target={item.targetSignalScore.toString()}
                    pct={signalProgress}
                    tone={signalConfirmed ? 'bg-positive' : 'bg-accent'}
                  />
                </div>
                {scanned ? (
                  <p className="mt-1.5 font-mono text-[10px] text-ink-3">
                    RSI {Math.round(item.rsi)} · MACD hist {item.macdHistogram.toFixed(2)} · Vol {formatVolumeRatio(item.volumeRatio)} ·{' '}
                    {isKnown(item.signalScore) && isKnown(item.scoreDelta) ? `score ${changeText(item.scoreDelta, item.signalScore)} since scan` : changeText(item.scoreDelta, item.signalScore)} <AsOfMark open={item.scoreOpen} scoredThrough={item.scoredThrough} />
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
