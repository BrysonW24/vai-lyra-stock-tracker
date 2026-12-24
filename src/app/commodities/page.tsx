import { PageHeader } from '@/components/ScreenKitForms';
import { AppShell } from '@/components/AppShell';
import { CommoditiesCard, CommoditiesFailed } from '@/components/CommoditiesCard';
import { getDashboardData } from '@/lib/data';
import { readCommodityPrices } from '@/lib/world/commodity-prices';
import { readMonthlyPrices } from '@/lib/world/monthly-prices';

export const metadata = { title: 'Commodities' };

export default async function CommoditiesPage() {
  const [data, read, monthly] = await Promise.all([getDashboardData(), readCommodityPrices(), readMonthlyPrices()]);
  const failed = read.status === 'failed';

  return (
    <AppShell data={data}>
      <div className="mx-auto max-w-3xl space-y-[12px] pb-28 xl:pb-6">
        <PageHeader title="Commodities" sub={failed ? 'Could not load' : 'The raw materials behind the build-out'} />
        {failed ? <CommoditiesFailed /> : <CommoditiesCard prices={read.status === 'ok' ? read.prices : {}} monthly={monthly} />}
      </div>
    </AppShell>
  );
}
