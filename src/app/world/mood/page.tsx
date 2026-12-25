import { AppShell } from '@/components/AppShell';
import { MoodScreen } from '@/components/market-mood/MarketMood';
import { getDashboardData } from '@/lib/data';
import { readMarketMood, readMoodPast } from '@/lib/market-mood/read';

export const metadata = { title: 'Market mood', description: 'How nervous or confident US shares look, 0 to 100, from five measured parts.' };

export const dynamic = 'force-dynamic';

/** Market mood for US shares: the arc look of market-mood-second-v3.html, which the founder approved on 25 Dec 2026. */
export default async function MarketMoodPage({ searchParams }: { searchParams: Promise<{ close?: string | string[] }> }) {
  const [{ close }, data, read, past] = await Promise.all([searchParams, getDashboardData(), readMarketMood(), readMoodPast()]);
  return (
    <AppShell data={data}>
      <div data-mood-state="live" className="mx-auto max-w-3xl space-y-[12px] pb-28 xl:max-w-[1160px] xl:pb-6">
        <MoodScreen read={read} past={past} last={close === 'last'} lastHref="/world/mood?close=last" />
      </div>
    </AppShell>
  );
}
