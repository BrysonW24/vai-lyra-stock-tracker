import { PageHeader } from '@/components/ScreenKitForms';
import { AppShell } from '@/components/AppShell';
import { CommoditiesCard, CommoditiesFailed } from '@/components/CommoditiesCard';
import { getDashboardData } from '@/lib/data';
import { readCommodityPrices } from '@/lib/world/commodity-prices';

export const metadata = { title: 'Commodities' };

export default async function CommoditiesPage() {
  const [data, read] = await Promise.all([getDashboardData(), readCommodityPrices()]);
  const failed = read.status === 'failed';

  return (
    <AppShell data={data}>
      <div className="mx-auto max-w-3xl space-y-[12px] pb-28 xl:pb-6">
        <PageHeader title="Commodities" sub={failed ? 'Could not load' : 'The raw materials behind the build-out'} />
        {failed ? <CommoditiesFailed /> : <CommoditiesCard prices={read.status === 'ok' ? read.prices : {}} />}
      </div>
    </AppShell>
  );
}
