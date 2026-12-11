import { AppShell } from '@/components/AppShell';
import { PageHeading } from '@/components/PageHeading';
import { ChartsView } from '@/components/charts/ChartsView';
import { getDashboardData } from '@/lib/data';

export const metadata = { title: 'Charts' };

export default async function ChartsPage() {
  const data = await getDashboardData();

  return (
    <AppShell data={data}>
      <PageHeading>Charts</PageHeading>
      <div className="space-y-3 pb-28 xl:pb-6">
        <ChartsView data={data} />
      </div>
    </AppShell>
  );
}
