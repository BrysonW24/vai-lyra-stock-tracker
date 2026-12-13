import { pageTitleClass } from '@/lib/ui';
import { SOLO_NOT_SCORED_NOTE } from '@/lib/solo-not-scored';

/** The page heading: one word. What the list is shows in the list itself. */
export function WatchlistHeading() {
  return <h1 className={pageTitleClass}>Watchlist</h1>;
}

/**
 * Where the figures come from, how the score works and where the list is kept: one muted line
 * under the list, with the detail behind "How it works" on every width. None of it sits in the
 * body of the page.
 */
export function WatchlistSource({ bands, cadence, soloMode }: { bands: string; cadence: string; soloMode: boolean }) {
  return (
    <details className="px-1 text-xs text-ink-3" data-watchlist-source>
      <summary className="inline-flex min-h-11 cursor-pointer items-center gap-1">
        <span data-watchlist-lede>{soloMode ? 'Saved on this device.' : cadence}</span>
        <span className="font-medium text-blue-info">How it works</span>
      </summary>
      <div className="space-y-1.5 pb-2 leading-relaxed">
        <p>
          <span className="font-semibold text-ink-2">Setup score (0-100)</span> = how strongly each name reads as a beaten-down
          stock showing an early turn, from five signals: RSI in the reset band, an improving (still-negative) MACD
          histogram, price near its 60-day low, trend and volume. {bands} Higher means a clearer early-turn setup - not
          buying strength, and not a price target or fundamentals rating.
        </p>
        {soloMode ? (
          <>
            <p>{cadence}</p>
            <p>How close a price is to your level comes from the latest market prices Lyra can read.</p>
            <p>Solo sends no alerts.</p>
            <p>{SOLO_NOT_SCORED_NOTE}</p>
          </>
        ) : (
          <p>A rule is met when the score reaches your threshold and, if you set a price level, the price is at or under it.</p>
        )}
      </div>
    </details>
  );
}
