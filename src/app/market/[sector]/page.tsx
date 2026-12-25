import { notFound } from 'next/navigation';
import { AppShell } from '@/components/AppShell';
import { readHeatMarket } from '@/components/market/MarketMapLoader';
import { SectorPage } from '@/components/market/MarketPages';
import { getDashboardData } from '@/lib/data';
import { groupName } from '@/lib/market/heat-map';

/** The tab is named for the sector: "Technology · Lyra". */
export async function generateMetadata({ params }: { params: Promise<{ sector: string }> }) {
  return { title: groupName((await params).sector) ?? 'Sector' };
}

/** chart-heat-map-v3.html, second frame: a sector opened from its tile. */
export default async function MarketSectorPage({ params }: { params: Promise<{ sector: string }> }) {
  const { sector } = await params;
  if (groupName(sector) === null) notFound();
  const data = await getDashboardData();
  return (
    <AppShell data={data}>
      <div className="mx-auto max-w-[1072px] pb-28 xl:pb-6">
        <SectorPage sector={sector} read={await readHeatMarket(data)} data={data} />
      </div>
    </AppShell>
  );
}
