import { AppShell } from '@/components/AppShell';
import { SoldSharesView } from '@/components/portfolio/SoldSharesView';
import { getDashboardData } from '@/lib/data';

export const metadata = { title: 'Shares you sold' };

export default async function SoldSharesPage() {
  const data = await getDashboardData();
  return (
    <AppShell data={data}>
      <SoldSharesView />
    </AppShell>
  );
}
