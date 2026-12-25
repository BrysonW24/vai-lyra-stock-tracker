import { AppShell } from '@/components/AppShell';
import { MarketMoodOutline, MOOD_TITLE, MoodScreen } from '@/components/market-mood/MarketMood';
import { MoodOnBoard } from '@/components/market-mood/MoodOnBoard';
import { MoodPastCard } from '@/components/market-mood/MoodPastCard';
import { MoodRow } from '@/components/market-mood/MoodRow';
import { PageHeader } from '@/components/ScreenKitForms';
import { SimpleMarkets, type MarketsRead } from '@/components/simple/SimpleMarkets';
import { getDashboardData } from '@/lib/data';
import type { WorldCardRow } from '@/lib/world/text';
import { FOUR, PAGE_STATES, ROW_STATES } from './states';

export const metadata = { title: 'Visual library: Market mood' };

/** A fixed moment for the made-up closes: Thu 24 Dec 2026, 10am in Sydney. */
const NOW = Date.parse('2026-12-23T23:00:00Z');
const row = (region: WorldCardRow['region'], label: string, index: string, symbol: string, change: string): WorldCardRow => ({ region, label, index, symbol, change, tone: change.startsWith('-') ? 'down' : 'up', trading: false, day: 'Wed 23 Dec close', session: '2026-12-23', since: null });
const MARKETS: MarketsRead = {
  status: 'stored',
  card: {
    asOf: '2026-12-23T22:55:00Z', freshUntil: '2026-12-23T23:25:00Z',
    rows: [row('asia', 'Asia', 'Nikkei 225', '^N225', '+0.8%'), row('europe', 'Europe', 'STOXX 600', '^STOXX', '-0.1%'), row('us', 'United States', 'S&P 500', '^GSPC', '+0.6%'), row('australia', 'Australia', 'ASX 200', '^AXJO', '+0.4%')],
  },
};

/** Market mood on made-up readings, one state an address (?state=four-parts), so each can be pictured. Nothing links here. */
export default async function VisualLibraryMarketMoodPage({ searchParams }: { searchParams: Promise<{ state?: string | string[] }> }) {
  const [{ state }, data] = await Promise.all([searchParams, getDashboardData()]);
  const name = typeof state === 'string' ? state : 'reading';
  const shown = (Object.hasOwn(PAGE_STATES, name) ? PAGE_STATES[name] : undefined) ?? PAGE_STATES.reading!;
  return (
    <AppShell data={data}>
      <div data-mood-state={name} className="mx-auto max-w-3xl space-y-[12px] pb-28 xl:max-w-[1160px] xl:pb-6">
        {name === 'home' ? (
          <>
            <PageHeader title="Home's Markets card" sub="Made-up figures" backHref="/visual-library" />
            {ROW_STATES.map(([each, read]) => <div key={each} data-mood-home={each}><SimpleMarkets read={MARKETS} nowMs={NOW} mood={<MoodRow read={read} />} /></div>)}
          </>
        ) : name === 'board' ? (
          <>
            <PageHeader title="World board" sub="Made-up figures" backHref="/visual-library" />
            {[PAGE_STATES.reading!.read, { status: 'ok' as const, latest: FOUR, before: null }].map((read, at) => <div key={at} className="terminal-panel rounded-card p-[16px]"><MoodOnBoard read={read} /></div>)}
          </>
        ) : name === 'loading' ? (
          <>
            <PageHeader title={MOOD_TITLE} sub="US shares" backHref="/visual-library" />
            <p className="sr-only">Loading, as it is drawn before a reading arrives</p>
            <MarketMoodOutline />
          </>
        ) : (
          <MoodScreen read={shown.read} past={<MoodPastCard past={shown.past} />} last={shown.last} lastHref="/visual-library/market-mood?state=last-reading" />
        )}
      </div>
    </AppShell>
  );
}
