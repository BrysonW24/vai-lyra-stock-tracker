import { AppShell } from '@/components/AppShell';
import { readHeatMarket } from '@/components/market/MarketMapLoader';
import { MarketPage } from '@/components/market/MarketPages';
import { getDashboardData } from '@/lib/data';
import { readTurning } from '@/lib/market/turning-read';

export const metadata = { title: 'The market by sector' };

/** Every sector on the heat map, where the map's "N smaller" tile leads. */
export default async function MarketBySectorPage() {
  const data = await getDashboardData();
  const [read, turning] = await Promise.all([readHeatMarket(data), readTurning()]);
  return (
    <AppShell data={data}>
      <div className="mx-auto max-w-[1072px] pb-28 xl:pb-6">
        <MarketPage read={read} data={data} turning={turning} />
      </div>
    </AppShell>
  );
}
