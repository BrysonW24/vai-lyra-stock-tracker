import { AppShell } from '@/components/AppShell';
import { PageHeader } from '@/components/ScreenKitForms';
import { SimulationLab } from '@/components/simulation/SimulationLab';
import { getDashboardData } from '@/lib/data';

export const metadata = { title: 'What-if tests' };

export default async function SimulationPage() {
  const data = await getDashboardData();
  const soloMode = !(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );

  return (
    <AppShell data={data}>
      <div className="mb-3"><PageHeader title="What-if tests" sub="Change the example numbers to test a trade." /></div>
      <SimulationLab
        portfolio={data.portfolio}
        signals={data.signals}
        soloMode={soloMode}
      />
    </AppShell>
  );
}
