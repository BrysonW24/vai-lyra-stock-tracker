import { AppShell } from '@/components/AppShell';
import { HoldingsEditor } from '@/components/portfolio/HoldingsEditor';
import { getDashboardData } from '@/lib/data';

export const metadata = { title: 'Your holdings' };

export default async function HoldingsPage() {
  const data = await getDashboardData();

  return (
    <AppShell data={data}>
      <HoldingsEditor data={data} />
    </AppShell>
  );
}
