import { AppShell } from '@/components/AppShell';
import { RadarList } from '@/components/radar/RadarList';
import { getDashboardData } from '@/lib/data';
import { groupName } from '@/lib/group-names';

export const metadata = { title: "Today's scan" };

/** The calendar day of an instant in Sydney, for "Scanned today". */
const sydneyDay = (at: Date) => at.toLocaleDateString('en-CA', { timeZone: 'Australia/Sydney' });

export default async function RadarPage({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  const { show } = await searchParams;
  const data = await getDashboardData();
  const scanned = new Set(data.signals.map((signal) => signal.symbol));
  // The scan's own group names (the same as Updates); a name with no group shows its company alone.
  const groups = Object.fromEntries(
    data.tickers.filter((ticker) => scanned.has(ticker.symbol) && ticker.category).map((ticker) => [ticker.symbol, groupName(ticker.category)]),
  );
  // The time the list can vouch for: the newest figure it actually read, never an example's.
  const readAt = data.signals.filter((signal) => !signal.sample).map((signal) => signal.lastUpdated).sort().at(-1) ?? null;
  const readToday = readAt !== null && !Number.isNaN(new Date(readAt).getTime()) && sydneyDay(new Date(readAt)) === sydneyDay(new Date());

  return (
    <AppShell data={data}>
      <RadarList
        signals={data.signals}
        groups={groups}
        portfolioSymbols={data.portfolio.map((holding) => holding.symbol)}
        watchlistSymbols={data.watchlist.map((item) => item.symbol)}
        solo={data.mode !== 'supabase'}
        unavailable={data.unavailable === true}
        readAt={readAt}
        readToday={readToday}
        initialShow={show === 'setups' ? 'setups' : undefined}
      />
    </AppShell>
  );
}
