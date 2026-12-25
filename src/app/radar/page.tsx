import { AppShell } from '@/components/AppShell';
import { RadarList } from '@/components/radar/RadarList';
import { getDashboardData } from '@/lib/data';
import { groupName } from '@/lib/group-names';
import { priceSource } from '@/lib/market/heat-words';
import { readScanList } from '@/lib/market/scan-list';
import { latestSession, stockDots } from '@/lib/market/stock-dots';
import { parseScoreBand } from '@/lib/score-bands';

export const metadata = { title: "Today's scan" };

/** The calendar day of an instant in Sydney, for "Scanned today". */
const sydneyDay = (at: Date) => at.toLocaleDateString('en-CA', { timeZone: 'Australia/Sydney' });

export default async function RadarPage({ searchParams }: { searchParams: Promise<{ show?: string; band?: string }> }) {
  const { show, band } = await searchParams;
  const data = await getDashboardData();
  const scanned = new Set(data.signals.map((signal) => signal.symbol));
  // The scan's own group names (the same as Updates); a name with no group shows its company alone.
  const groups = Object.fromEntries(
    data.tickers.filter((ticker) => scanned.has(ticker.symbol) && ticker.category).map((ticker) => [ticker.symbol, groupName(ticker.category)]),
  );
  // The time the list can vouch for: the newest figure it actually read, never an example's.
  const readAt = data.signals.filter((signal) => !signal.sample).map((signal) => signal.lastUpdated).sort().at(-1) ?? null;
  const readToday = readAt !== null && !Number.isNaN(new Date(readAt).getTime()) && sydneyDay(new Date(readAt)) === sydneyDay(new Date());

  // The dots need Lyra's own scan. Their read isn't waited for: the list is drawn first, and the card says it is reading.
  const live = data.signals.filter((signal) => !signal.sample && signal.close > 0);
  const session = latestSession(live);
  const dots = data.mode === 'supabase' && !data.unavailable && live.length > 0
    ? {
        scan: readScanList(live).then((list) => (list && list.rows.length > 0 ? stockDots(list.rows) : null)),
        sub: [`${live.length} ${live.some((signal) => signal.symbol.includes('.')) ? '' : 'US '}${live.length === 1 ? 'name' : 'names'}`, session.day].filter(Boolean).join(' · '),
        source: priceSource(session),
      }
    : undefined;

  return (
    <AppShell data={data}>
      <RadarList
        signals={data.signals}
        dots={dots}
        groups={groups}
        portfolioSymbols={data.portfolio.map((holding) => holding.symbol)}
        watchlistSymbols={data.watchlist.map((item) => item.symbol)}
        solo={data.mode !== 'supabase'}
        mode={data.mode}
        unavailable={data.unavailable === true}
        readAt={readAt}
        readToday={readToday}
        initialShow={show === 'setups' ? 'setups' : undefined}
        // Home's "Scores at a glance" rows open one band; an unknown value is ignored.
        initialBand={parseScoreBand(band) ?? undefined}
        bandEdges={data.thresholds}
      />
    </AppShell>
  );
}
