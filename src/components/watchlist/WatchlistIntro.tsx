import { OpeningRow, PageHeader } from '@/components/ScreenKitForms';
import { SourceLine } from '@/components/ScreenKit';
import { SOLO_NOT_SCORED_NOTE } from '@/lib/solo-not-scored';

/** The page heading: one word. What the list is shows in the list itself. */
export function WatchlistHeading() {
  return <PageHeader title="Watchlist" />;
}

/**
 * How the score works and where the list is kept, behind one row under the list, then the kit's
 * source line. None of it sits in the body of the page.
 */
export function WatchlistSource({ bands, cadence, soloMode }: { bands: string; cadence: string; soloMode: boolean }) {
  return (
    <div className="space-y-2 px-1" data-watchlist-source>
      <ul>
        <OpeningRow name="How the score works">
          <div className="space-y-1.5 leading-relaxed">
            <p>
              <span className="font-semibold text-ink">Setup score (0-100)</span> = how strongly each name reads as a beaten-down
              stock showing an early turn, from five signals: RSI in the reset band, an improving (still-negative) MACD
              histogram, price near its 60-day low, trend and volume. {bands} Higher means a clearer early-turn setup - not
              buying strength, and not a price target or fundamentals rating.
            </p>
            <p data-watchlist-lede>{cadence}</p>
            {soloMode ? (
              <>
                <p>Your list is saved on this device.</p>
                <p>How close a price is to your level comes from the latest market prices Lyra can read.</p>
                <p>Solo sends no alerts.</p>
                <p>{SOLO_NOT_SCORED_NOTE}</p>
              </>
            ) : (
              <p>A rule is met when the score reaches your threshold and, if you set a price level, the price is at or under it.</p>
            )}
          </div>
        </OpeningRow>
      </ul>
      <SourceLine />
    </div>
  );
}
