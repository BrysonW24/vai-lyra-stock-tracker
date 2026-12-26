import { AppShell } from '@/components/AppShell';
import { IndexOrStocksView } from '@/components/portfolio/IndexOrStocksView';
import { getDashboardData } from '@/lib/data';

export const metadata = { title: 'Index fund or stocks' };

export default async function IndexOrStocksPage() {
  const data = await getDashboardData();
  return (
    <AppShell data={data}>
      <IndexOrStocksView data={data} />
    </AppShell>
  );
}
