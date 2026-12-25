import { AppShell } from '@/components/AppShell';
import { readHeatMarket } from '@/components/market/MarketMapLoader';
import { MarketPage } from '@/components/market/MarketPages';
import { getDashboardData } from '@/lib/data';

export const metadata = { title: 'The market by sector' };

/** Every sector on the heat map, where the map's "N smaller" tile leads. */
export default async function MarketBySectorPage() {
  const data = await getDashboardData();
  return (
    <AppShell data={data}>
      <div className="mx-auto max-w-[1072px] pb-28 xl:pb-6">
        <MarketPage read={await readHeatMarket(data)} data={data} />
      </div>
    </AppShell>
  );
}
