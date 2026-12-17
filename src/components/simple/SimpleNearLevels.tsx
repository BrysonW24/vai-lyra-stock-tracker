import { Crosshair } from 'lucide-react';
import type { WatchlistRow } from '@/types/scanner';
import { TickerRow } from '@/components/ScreenKit';
import { DataMark } from '@/components/phone/DataLabel';
import { SimpleSection } from '@/components/simple/SimpleSection';
import { formatCurrency } from '@/lib/format';
import { tradeCurrency } from '@/lib/symbols';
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

/** The level in its listing's currency: BHP.AX in A$, a US name in $, any other a plain number. */
function levelMoney(value: number, symbol: string): string {
  const currency = tradeCurrency(symbol);
  return formatCurrency(value, currency === 'unknown' ? '' : currency);
}

/** "1% below", "3% above", "At your level": the distance is ink, never green or red. */
function distanceWords(distance: number): string {
  const pct = Math.round(Math.abs(distance));
  if (pct === 0) return 'At your level';
  return `${pct}% ${distance < 0 ? 'below' : 'above'}`;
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
          sub={levelMoney(row.targetBuyZone as number, row.symbol)}
          href={`/tickers/${row.symbol}`}
          prefetch={false}
        />
      ))}
    </ul>
  ));
}
