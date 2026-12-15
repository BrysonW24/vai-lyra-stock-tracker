import { AppShell } from '@/components/AppShell';
import { PageHeader } from '@/components/ScreenKitForms';
import { CapitalFlowsView } from '@/components/flows/CapitalFlowsView';
import { getDashboardData } from '@/lib/data';

export const metadata = { title: 'Insiders and expansion' };

export default async function FlowsPage() {
  const data = await getDashboardData();

  return (
    <AppShell data={data}>
      <div className="mb-3"><PageHeader title="Insiders and expansion" sub="Insider trades and company expansion." /></div>
      <div className="space-y-3 pb-28 xl:pb-6">
        <CapitalFlowsView />
      </div>
    </AppShell>
  );
}
