import { PageHeader } from '@/components/ScreenKitForms';
import { AppShell } from '@/components/AppShell';
import { CommoditiesCard } from '@/components/CommoditiesCard';
import { getDashboardData } from '@/lib/data';

export const metadata = { title: 'Commodities' };

export default async function CommoditiesPage() {
  const data = await getDashboardData();

  return (
    <AppShell data={data}>
      <div className="space-y-3 pb-28 xl:pb-6">
        <PageHeader title="Commodities" sub="The raw materials behind the build-out" />
        <CommoditiesCard />
      </div>
    </AppShell>
  );
}
