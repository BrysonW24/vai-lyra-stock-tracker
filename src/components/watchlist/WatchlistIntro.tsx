import { pageTitleClass } from '@/lib/ui';

/**
 * The watchlist's heading for a reader new to it (row 425, audit V4-021 and V4-022): one short
 * line on what the list is and how often it updates, with the score explained behind "How the
 * score works" on every width, and a plain empty state that points at the form.
 */
export function WatchlistIntro({ bands, cadence }: { bands: string; cadence: string }) {
  return (
    <div className="border-b border-line px-3 py-3">
      <h1 className={pageTitleClass}>Watchlist triggers</h1>
      <p className="mt-1 text-xs leading-relaxed text-ink-2" data-watchlist-lede>
        The names you follow, each with its setup score and how close it is to your level. {cadence}
      </p>
      <details className="mt-1">
        <summary className="inline-flex min-h-[44px] cursor-pointer items-center text-xs font-medium text-blue-info md:min-h-0 md:py-1">
          How the score works
        </summary>
        <p className="pb-1 text-xs leading-relaxed text-ink-3">
          <span className="font-semibold text-ink-2">Setup score (0-100)</span> = how strongly each name reads as a beaten-down
          stock showing an early turn, from five signals: RSI in the reset band, an improving (still-negative) MACD
          histogram, price near its 60-day low, trend and volume. {bands} Higher means a clearer early-turn setup - not
          buying strength, and not a price target or fundamentals rating.
        </p>
      </details>
    </div>
  );
}

export function WatchlistEmpty() {
  return (
    <div className="px-3 py-8 text-center" data-watchlist-empty>
      <p className="text-sm font-semibold text-ink-title">You are not watching any names yet</p>
      <p className="mt-1 text-xs text-ink-3">Add one with a price or a score, and Lyra shows how close it is to your level here.</p>
      <a
        href="#watch-rule"
        className="mt-3 inline-flex min-h-[44px] items-center rounded-cell border border-accent-border bg-accent-tint px-3 text-sm font-semibold text-accent sm:min-h-0 sm:py-1.5"
      >
        Add your first name
      </a>
    </div>
  );
}
