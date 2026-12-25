import { AppShell } from '@/components/AppShell';
import { AfterTaxView } from '@/components/portfolio/AfterTaxView';
import { getDashboardData } from '@/lib/data';

export const metadata = { title: 'What you would keep after tax' };

export default async function AfterTaxPage() {
  const data = await getDashboardData();
  return (
    <AppShell data={data}>
      <AfterTaxView data={data} />
    </AppShell>
  );
}
