import { ArrowUpDown } from 'lucide-react';
import { AskAbout } from '@/components/chat/AskAbout';
import { MoveBars } from '@/components/ScreenKitCharts';
import { SimpleSection } from '@/components/simple/SimpleSection';
import type { CardAsk } from '@/lib/launcher-events';
import { moveSession, sharedSession } from '@/lib/home-words';
import { listingOf } from '@/lib/price-as-of';
import { formatMove, moveSide } from '@/lib/updates/flat-band';
import type { DashboardData, SignalRow } from '@/types/scanner';

const EACH_SIDE = 3;
const marketOf = (signal: SignalRow) => listingOf(signal.symbol).sessions ?? listingOf(signal.symbol).place;

/**
 * The biggest rises and falls in the scan, each from its own market's newest session, as home-v3.html orders them:
 * the largest rise first and the largest fall last. Only a real read counts: a database scan, or a Solo row
 * recomputed from public daily prices. A sample or authored row never does, nor a move inside the flat band, nor a
 * move with no day.
 */
export function biggestMoves(data: DashboardData, each = EACH_SIDE): SignalRow[] {
  if (data.unavailable) return [];
  const read = data.signals.filter((signal) => !signal.sample && (data.generatedFrom === 'supabase' || signal.scoredOn === 'daily') && Number.isFinite(signal.priceChange1d));
  const newest = new Map<string, string>();
  for (const signal of read) {
    const day = moveSession(signal)?.day;
    if (day && day > (newest.get(marketOf(signal)) ?? '')) newest.set(marketOf(signal), day);
  }
  const current = read.filter((signal) => moveSession(signal)?.day === newest.get(marketOf(signal)) && newest.has(marketOf(signal)));
  const largest = (side: 'up' | 'down') => current
    .filter((signal) => moveSide(signal.priceChange1d) === side)
    .sort((a, b) => Math.abs(b.priceChange1d) - Math.abs(a.priceChange1d))
    .slice(0, each);
  return [...largest('up'), ...largest('down').reverse()];
}

/** The day over the bars: one day when every bar shares it, otherwise each market's own ("US Wednesday · ASX Thursday"). */
export function moveDays(moves: readonly SignalRow[], now?: Date): string {
  const all = sharedSession(moves, now);
  if (all) return all.open ? 'Moving in the session now' : all.day;
  return [...new Set(moves.map(marketOf))]
    .map((market) => {
      const session = sharedSession(moves.filter((signal) => marketOf(signal) === market), now);
      return `${market} ${!session || session.open ? 'moving now' : session.day}`;
    })
    .join(' · ');
}

/** "Biggest moves in what Lyra scans" on Home (home-v3.html, frame 1c). Null when no real move was read. */
export function SimpleBiggestMoves({ moves, ask = null }: { moves: readonly SignalRow[]; ask?: CardAsk | null }) {
  if (moves.length === 0) return null;
  return (
    <SimpleSection title="Biggest moves in what Lyra scans" icon={ArrowUpDown} group="discover" sub={moveDays(moves)} href="/radar" linkLabel="Open radar" rows>
      <div data-movers className="py-2">
        <MoveBars label="Biggest moves" rows={moves.map((signal) => ({ name: signal.symbol, value: signal.priceChange1d, text: formatMove(signal.priceChange1d) }))} />
      </div>
      <AskAbout ask={ask} />
    </SimpleSection>
  );
}
