import { Crosshair } from 'lucide-react';
import type { WatchlistRow } from '@/types/scanner';
import { TickerRow } from '@/components/ScreenKit';
import { DataMark } from '@/components/phone/DataLabel';
import { SimpleSection } from '@/components/simple/SimpleSection';
import { formatListingPrice } from '@/lib/format';
import { APPROACHING_WITHIN_PCT } from '@/lib/watchlist-rule';

/** Home shows this many; the Watchlist page has the rest. */
const SHOWN = 3;

/**
 * The watchlist names whose price is within APPROACHING_WITHIN_PCT of the level the reader set, the
 * same distance the engine calls "approaching", either side. A level that cannot be checked (a split
 * Lyra cannot read across), a name not scanned, or a rule that watches the score alone has no
 * distance, so it is left out rather than shown as near.
 */
export function nearLevelRows(rows: WatchlistRow[]): WatchlistRow[] {
  return rows
    .filter((row) => row.targetBuyZone !== null && !row.levelUnchecked && row.scanned !== false && Number.isFinite(row.distanceToTarget))
    .filter((row) => Math.abs(row.distanceToTarget) <= APPROACHING_WITHIN_PCT)
    .sort((a, b) => Math.abs(a.distanceToTarget) - Math.abs(b.distanceToTarget));
}

/**
 * "1% below", "3% above", "Under 1% above", "At your level": the distance is ink, never green or red.
 * Only a distance of exactly 0 is at the level, as on Watchlist; a gap under 1% never rounds onto it.
 */
export function distanceWords(distance: number): string {
  if (distance === 0) return 'At your level';
  const side = distance < 0 ? 'below' : 'above';
  const size = Math.abs(distance);
  return size < 1 ? `Under 1% ${side}` : `${Math.round(size)}% ${side}`;
}

/**
 * "Names near your price levels" on Home, as home-widgets-money.html draws it: the header row, then up
 * to three names, closest first, each with how far it is from the level and the level itself. The
 * arrow opens Watchlist, where every level is set; a row opens the name.
 */
export function SimpleNearLevels({ rows, sample = false }: { rows: WatchlistRow[]; sample?: boolean }) {
  const near = nearLevelRows(rows);
  const card = (sub: string | undefined, children?: React.ReactNode) => (
    <SimpleSection
      title="Names near your price levels"
      icon={Crosshair}
      href="/watchlist"
      linkLabel="Open watchlist"
      sub={sub}
      rows
      chip={sample ? <DataMark kind="sample" /> : undefined}
    >
      {children}
    </SimpleSection>
  );
  if (near.length === 0) return card('None near a level');
  return card(undefined, (
    <ul>
      {near.slice(0, SHOWN).map((row) => (
        <TickerRow
          key={row.symbol}
          symbol={row.symbol}
          company={row.companyName}
          value={distanceWords(row.distanceToTarget)}
          sub={formatListingPrice(row.targetBuyZone as number, row.symbol)}
          href={`/tickers/${row.symbol}`}
          prefetch={false}
        />
      ))}
    </ul>
  ));
}
