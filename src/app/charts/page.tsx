import { AppShell } from '@/components/AppShell';
import { PageHeader } from '@/components/ScreenKitForms';
import { ChartsView } from '@/components/charts/ChartsView';
import { getDashboardData } from '@/lib/data';

export const metadata = { title: 'Charts' };

export default async function ChartsPage() {
  const data = await getDashboardData();

  return (
    <AppShell data={data}>
      <div className="mb-3"><PageHeader title="Charts" sub="Compare your book, markets and the economy." /></div>
      <div className="space-y-3 pb-28 xl:pb-6">
        <ChartsView data={data} />
      </div>
    </AppShell>
  );
}
