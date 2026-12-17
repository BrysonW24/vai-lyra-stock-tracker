import { AppShell } from '@/components/AppShell';
import { PageHeader } from '@/components/ScreenKitForms';
import { CalculatorsView } from '@/components/calculators/CalculatorsView';
import { getDashboardData } from '@/lib/data';

export const metadata = { title: 'Calculators' };

export default async function CalculatorsPage() {
  const data = await getDashboardData();

  return (
    <AppShell data={data}>
      <div className="mb-3"><PageHeader title="Calculators" sub="Explore returns, income and risk." /></div>
      <CalculatorsView />
    </AppShell>
  );
}
