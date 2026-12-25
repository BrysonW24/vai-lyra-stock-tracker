import { AppShell } from '@/components/AppShell';
import { DataUnavailable } from '@/components/DataUnavailable';
import { PageHeader } from '@/components/ScreenKitForms';
import { SimulationLab } from '@/components/simulation/SimulationLab';
import { getDashboardData } from '@/lib/data';
import { getUserConstraints } from '@/lib/ai/user-context';

export const metadata = { title: 'What-if tests' };

export default async function SimulationPage() {
  const [data, constraints] = await Promise.all([getDashboardData(), getUserConstraints().catch(() => null)]);
  const soloMode = !(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );

  return (
    <AppShell data={data}>
      <div className="mb-3"><PageHeader title="What-if tests" /></div>
      {constraints?.unread ? (
        <DataUnavailable what="your cash and currency" />
      ) : (
        <SimulationLab
          portfolio={data.portfolio}
          signals={data.signals}
          soloMode={soloMode}
          baseCurrency={constraints ? (constraints.baseCurrency ?? null) : undefined}
        />
      )}
    </AppShell>
  );
}
